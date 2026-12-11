// Test-only HTTP adapter. Never imported by the application; loopback and isolated in-memory DB only.
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { executeAction } from "../lib/server/actions";
import type { ActorContext } from "../lib/server/auth";
import { AI_MODEL } from "../lib/server/ai";
import { AppError } from "../lib/server/config";
import { initialize, sign } from "./local-ai-fixture.mjs";
async function main() {
  assert.equal(process.env.UPMO_LOCAL_AI_TEST, "approved-010");
  assert.equal(process.env.UPMO_MODE, "live");
  process.env.UPMO_AI_ENABLED = "1";
  const db = await initialize();
  const company = "c0000000-0000-4000-8000-000000000001";
  const user = "c1000000-0000-4000-8000-000000000001";
  await db.query(
    "insert into public.companies(id,name) values($1,'隔離ローカル検証')",
    [company],
  );
  await db.query("insert into auth.users(id) values($1)", [user]);
  await db.query(
    "insert into public.users(id,company_id,kagimo_id,name,email,role,invited) values($1,$2,'local-fixture','ローカル検証利用者','test@example.invalid','owner',false)",
    [user, company],
  );
  await db.query(
    "insert into private.identity_links(issuer,subject,user_id,verified_email) values('https://www.kagimo.app','local-fixture',$1,'test@example.invalid')",
    [user],
  );
  let queue = Promise.resolve();
  function rpc<T = Record<string, unknown>>(
    op: string,
    payload: Record<string, unknown> = {},
  ): Promise<T> {
    const work = queue.then(async () => {
      await db.exec("set role anon");
      try {
        return (
          await db.query<{ result: T }>(
            "select public.upmo_rpc($1,$2,$3,$4,$5) as result",
            sign(op, payload),
          )
        ).rows[0].result as T;
      } finally {
        await db.exec("reset role");
      }
    });
    queue = work.then(
      () => {},
      () => {},
    );
    return work;
  }
  const tokenHash = "55".repeat(32);
  await rpc("session.create", {
    issuer: "https://www.kagimo.app",
    subject: "local-fixture",
    email: "test@example.invalid",
    tokenHash,
    accessToken: "local-test-no-provider-token",
    expiresMs: 600000,
  });
  const call: ActorContext["call"] = (op, payload = {}) =>
    rpc(op, { ...payload, tokenHash });
  const actor = {
    id: user,
    company_id: company,
    name: "ローカル検証利用者",
    email: "test@example.invalid",
    role: "owner" as const,
  };
  const context = { actor, call };
  const folder = await call<{ id: string }>("folder.create", {
    name: "隔離検証フォルダ",
    kind: "shared",
  });
  let requests = 0;
  let reserved = 0;
  let actual = 0.00082275;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(
      String(url),
      "https://api.openai.com/v1/responses",
      "External requests other than OpenAI are forbidden",
    );
    const payload = JSON.parse(String(options?.body));
    assert.equal(payload.model, AI_MODEL);
    assert.equal(payload.max_output_tokens, 2000);
    assert.equal(payload.store, false);
    assert.ok(Buffer.byteLength(String(options?.body)) <= 8000);
    if (requests >= 2 || reserved + 0.04 + 0.00082275 > 0.1)
      throw new AppError(
        429,
        "test_budget_limit",
        "検証予算の上限です。追加のAPI呼び出しは行いません",
      );
    reserved += 0.04;
    requests++;
    const response = await realFetch(url, options);
    if (response.ok) {
      const data = await response.clone().json();
      if (data.usage)
        actual +=
          (data.usage.input_tokens * 0.75 + data.usage.output_tokens * 4.5) /
          1000000;
    }
    return response;
  };
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url!, "http://127.0.0.1:3213");
      res.setHeader("Cache-Control", "no-store");
      if (url.pathname.startsWith("/api/")) {
        let result: unknown;
        if (url.pathname === "/api/workspace" && req.method === "GET")
          result = { ...(await call("workspace")), aiEnabled: true };
        else if (url.pathname === "/api/actions" && req.method === "POST") {
          assert.equal(req.headers.origin, "http://127.0.0.1:3213");
          let raw = "";
          for await (const chunk of req) {
            raw += chunk;
            if (Buffer.byteLength(raw) > 256000) throw Error("Body too large");
          }
          result = await executeAction(JSON.parse(raw), context, async (work) =>
            work(context),
          );
        } else if (
          url.pathname === "/api/local-verification" &&
          req.method === "GET"
        ) {
          await queue;
          const saved = (
            await db.query(
              "select q.question,q.answer,q.sources,q.generation,(select count(*)::int from public.access_logs l where l.target=q.id::text and l.action='questions.insert') as audit_count from public.questions q order by created_at",
            )
          ).rows;
          result = {
            requests,
            totalEstimatedUsd: actual,
            reservedCeilingIncludingPrevious: reserved + 0.00082275,
            questions: saved,
          };
        } else {
          res.writeHead(404);
          res.end();
          return;
        }
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(result));
        return;
      }
      // Proxy only the local Next.js UI/assets. Production/auth endpoints are never proxied.
      const upstream = await realFetch(
        "http://127.0.0.1:3214" + url.pathname + url.search,
        {
          headers: { accept: req.headers.accept ?? "*/*" },
          redirect: "manual",
        },
      );
      res.statusCode = upstream.status;
      const contentType =
        upstream.headers.get("content-type") ?? "application/octet-stream";
      res.setHeader("Content-Type", contentType);
      if (contentType.includes("text/html")) {
        res.end(await upstream.text());
      } else res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (error) {
      res.statusCode = error instanceof AppError ? error.status : 500;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          error:
            error instanceof AppError
              ? error.message
              : "ローカル検証処理に失敗しました",
        }),
      );
      console.error(
        "local-test-error",
        error instanceof AppError ? error.code : "fixture_error",
      );
    }
  });
  server.listen(3213, "127.0.0.1", () =>
    console.log(
      "Isolated UI: http://127.0.0.1:3213 — max 2 OpenAI requests, total < $0.10 including previous verification.",
    ),
  );
}
main().catch(() => {
  console.error("隔離環境の起動に失敗しました。APIは実行していません。");
  process.exitCode = 1;
});
