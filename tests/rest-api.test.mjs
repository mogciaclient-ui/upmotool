import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHmac, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
const key = Buffer.alloc(32, 7);
const sign = (
  op,
  payload,
  nonce = randomUUID(),
  timestamp = Math.floor(Date.now() / 1000),
) => {
  const text = JSON.stringify(payload);
  return [
    op,
    text,
    timestamp,
    nonce,
    createHmac("sha256", key)
      .update(`${timestamp}\n${nonce}\n${op}\n${text}`)
      .digest("hex"),
  ];
};
async function initialize() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(
    `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select on storage.objects to authenticated;create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;`,
  );
  let sql = await readFile(
    new URL("../database/schema.sql", import.meta.url),
    "utf8",
  );
  sql = sql
    .replace(
      "create extension if not exists vector with schema extensions;",
      "",
    )
    .replace(
      "embedding extensions.vector(1536)",
      "embedding double precision[]",
    );
  sql =
    sql.slice(0, sql.indexOf("-- Invoke with the user")) +
    sql.slice(sql.indexOf("-- Private bucket."));
  await db.exec(sql);
  await db.exec(
    await readFile(new URL("../database/api.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    await readFile(
      new URL("../database/rest-api.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(new URL("../database/ai-api.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    await readFile(
      new URL("../database/ai-verification-budget.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      new URL("../database/uploads-api.sql", import.meta.url),
      "utf8",
    ),
  );
  // Exercise the upgrade against the previous allow-list while preserving the live RPC body.
  const original = (
    await db.query(
      "select pg_get_functiondef('public.upmo_rpc(text,text,bigint,uuid,text)'::regprocedure) as definition",
    )
  ).rows[0].definition;
  await db.exec(
    original.replace(
      "not in('pdf','docx','txt','md','csv')",
      "not in('pdf','txt','md','csv')",
    ),
  );
  await db.exec(await readFile("database/docx-upload.sql", "utf8"));
  await db.exec(await readFile("database/docx-upload.sql", "utf8"));
  await db.exec(await readFile("database/ai-approved-quota.sql", "utf8"));
  await db.exec(await readFile("database/ai-monthly-budget.sql", "utf8"));
  await db.query("insert into private.rpc_config(signing_key) values($1)", [
    key,
  ]);
  await db.exec(
    await readFile("database/20261214060415_question_feedback.sql", "utf8"),
  );
  return db;
}
test("signed HTTPS RPC retains RLS, replay protection, atomic audit and session revocation", async () => {
  const db = await initialize();
  try {
    const call = async (op, args, params = sign(op, args)) => {
      await db.exec("set role anon");
      try {
        return (
          await db.query(
            "select public.upmo_rpc($1,$2,$3,$4,$5) as result",
            params,
          )
        ).rows[0].result;
      } finally {
        await db.exec("reset role");
      }
    };
    await assert.rejects(
      call("health", {}, [
        "health",
        "{}",
        Math.floor(Date.now() / 1000),
        randomUUID(),
        "00".repeat(32),
      ]),
      /invalid_rpc_signature/,
    );
    await assert.rejects(
      call(
        "health",
        {},
        sign("health", {}, randomUUID(), Math.floor(Date.now() / 1000) - 90),
      ),
      /invalid_rpc_signature/,
    );
    const signed = sign("health", {});
    const health = await call("health", {}, signed);
    assert.equal(health.publicTables, 13);
    assert.equal(health.role, "upmo_api");
    await assert.rejects(call("health", {}, signed), /rpc_replay/);
    const co = "b0000000-0000-4000-8000-000000000001",
      other = "b0000000-0000-4000-8000-000000000002",
      owner = "b1000000-0000-4000-8000-000000000001",
      member = "b1000000-0000-4000-8000-000000000002",
      foreign = "b1000000-0000-4000-8000-000000000003";
    await db.query(
      "insert into public.companies(id,name) values($1,'A'),($2,'B')",
      [co, other],
    );
    for (const [id, company, role] of [
      [owner, co, "owner"],
      [member, co, "member"],
      [foreign, other, "owner"],
    ]) {
      await db.query("insert into auth.users(id) values($1)", [id]);
      await db.query(
        "insert into public.users(id,company_id,kagimo_id,name,email,role,invited) values($1,$2,$3,$3,$3,$4,false)",
        [id, company, id, role],
      );
      await db.query(
        "insert into private.identity_links(issuer,subject,user_id,verified_email) values($1,$2,$3,$2)",
        ["https://www.kagimo.app", id, id],
      );
    }
    const session = async (id) => {
      const tokenHash = id.replaceAll("-", "") + "aa".repeat(16);
      await call("session.create", {
        issuer: "https://www.kagimo.app",
        subject: id,
        email: id,
        tokenHash,
        accessToken: "encrypted-test-only",
        expiresMs: 600000,
      });
      return tokenHash;
    };
    const ownerToken = await session(owner),
      memberToken = await session(member),
      foreignToken = await session(foreign);
    const { id: folderId } = await call("folder.create", {
      tokenHash: ownerToken,
      name: "Owner only",
      kind: "owner",
    });
    const ownPage = await call("page.save", {
      tokenHash: ownerToken,
      folderId,
      title: "Secret",
      body: "Secret budget",
    });
    assert.equal(
      (await call("workspace", { tokenHash: memberToken })).pages.length,
      0,
    );
    assert.equal(
      (await call("workspace", { tokenHash: foreignToken })).pages.length,
      0,
    );
    await assert.rejects(
      call("page.read", { tokenHash: memberToken, id: ownPage.id }),
      /not_found/,
    );
    await assert.rejects(
      call("page.save", {
        tokenHash: memberToken,
        id: ownPage.id,
        version: 1,
        title: "Overwrite",
        body: "No",
      }),
      /version_conflict|row-level security/,
    );
    const { id: shared } = await call("folder.create", {
      tokenHash: memberToken,
      name: "Shared",
      kind: "shared",
    });
    const page = await call("page.save", {
      tokenHash: memberToken,
      folderId: shared,
      title: "Rule",
      body: "Before",
    });
    await call("page.save", {
      tokenHash: memberToken,
      id: page.id,
      version: 1,
      title: "Rule",
      body: "After",
    });
    await assert.rejects(
      call("page.save", {
        tokenHash: memberToken,
        id: page.id,
        version: 1,
        title: "Rule",
        body: "Stale",
      }),
      /version_conflict/,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int as n from public.page_versions where page_id=$1",
          [page.id],
        )
      ).rows[0].n,
      2,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int as n from public.access_logs where target=$1",
          [page.id],
        )
      ).rows[0].n,
      2,
    );
    const uploadFolder = await call("folder.create", {
      tokenHash: ownerToken,
      name: "Upload owner",
      kind: "owner",
    });
    const filePayload = {
      tokenHash: ownerToken,
      folderId: uploadFolder.id,
      name: "rule.pdf",
      kind: "pdf",
      content: Buffer.from("%PDF-1.4 test original").toString("base64"),
      chunks: [{ page: 2, body: "BudgetPenguin deadline Friday 16:00" }],
    };
    await assert.rejects(
      call("file.authorize", {
        tokenHash: memberToken,
        folderId: uploadFolder.id,
      }),
      /folder_denied/,
    );
    await assert.rejects(
      call("file.upload", { ...filePayload, tokenHash: foreignToken }),
      /folder_denied/,
    );
    const docxPayload = {
      ...filePayload,
      name: "手順.docx",
      kind: "docx",
      content: (await readFile("tests/fixtures/upload-guide.docx")).toString(
        "base64",
      ),
      chunks: [{ page: 1, body: "旅費精算は翌月5日までです。" }],
    };
    await assert.rejects(
      call("file.upload", { ...docxPayload, tokenHash: memberToken }),
      /folder_denied/,
    );
    await assert.rejects(
      call("file.upload", {
        ...docxPayload,
        content: Buffer.from("invalid").toString("base64"),
      }),
      /invalid_docx/,
    );
    const docx = await call("file.upload", docxPayload);
    assert.equal(docx.status, "ready");
    assert.deepEqual(
      Buffer.from(
        (await call("file.download", { tokenHash: ownerToken, id: docx.id }))
          .content,
        "base64",
      ),
      Buffer.from(docxPayload.content, "base64"),
    );
    const uploaded = await call("file.upload", filePayload);
    assert.equal(uploaded.status, "ready");
    const downloaded = await call("file.download", {
      tokenHash: ownerToken,
      id: uploaded.id,
    });
    assert.equal(downloaded.content, filePayload.content);
    await assert.rejects(
      call("file.download", { tokenHash: memberToken, id: uploaded.id }),
      /not_found/,
    );
    assert.equal(
      (
        await call("question.sources", {
          tokenHash: ownerToken,
          folderId: uploadFolder.id,
        })
      ).find((source) => source.file_id === uploaded.id).page_number,
      2,
    );
    assert.equal(
      (
        await call("question.sources", {
          tokenHash: memberToken,
          folderId: uploadFolder.id,
        })
      ).length,
      0,
    );
    await assert.rejects(
      call("file.upload", {
        ...filePayload,
        name: "broken.txt",
        kind: "txt",
        chunks: [{ page: 0, body: "bad" }],
      }),
      /invalid_chunk/,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.file_versions where file_id=$1",
          [uploaded.id],
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.access_logs where target=$1 and action='files.insert'",
          [uploaded.id],
        )
      ).rows[0].n,
      1,
    );
    await db.exec(
      "alter table public.access_logs add constraint reject_upload check(action<>'files.insert') not valid",
    );
    await assert.rejects(
      call("file.upload", { ...filePayload, name: "atomic.txt", kind: "txt" }),
      /reject_upload/,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.files where name='atomic.txt'",
        )
      ).rows[0].n,
      0,
    );
    await db.exec(
      "alter table public.access_logs drop constraint reject_upload",
    );
    const chunks = await call("question.sources", {
      tokenHash: memberToken,
      folderId: shared,
    });
    const answer = await call("question.save", {
      tokenHash: memberToken,
      question: "Rule",
      sourceIds: chunks.map((c) => c.id),
      answer: "FORGED",
    });
    assert.equal(answer.answer, "After [1]");
    await assert.rejects(
      call("question.feedback", { tokenHash: ownerToken, id: answer.id }),
      /not_found/,
    );
    await assert.rejects(
      call("question.feedback", { tokenHash: foreignToken, id: answer.id }),
      /not_found/,
    );
    assert.equal(
      (
        await call("question.feedback", {
          tokenHash: memberToken,
          id: answer.id,
        })
      ).helpful,
      false,
    );
    assert.equal(
      (
        await call("question.feedback", {
          tokenHash: memberToken,
          id: answer.id,
        })
      ).ok,
      true,
    );
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from public.access_logs where action='questions.update' and target=$1",
          [answer.id],
        )
      ).rows[0].n,
      1,
    );
    const reported = await call("workspace", { tokenHash: ownerToken });
    assert.equal(
      reported.questions.find((q) => q.id === answer.id)?.helpful,
      false,
    );
    await assert.rejects(
      call("question.save", {
        tokenHash: memberToken,
        question: "Secret",
        sourceIds: (
          await call("question.sources", { tokenHash: ownerToken, folderId })
        ).map((c) => c.id),
      }),
      /source_changed/,
    );
    await assert.rejects(
      call("question.ai.reserve", {
        tokenHash: memberToken,
        question: "No budget configured",
        sourceIds: chunks.map((c) => c.id),
      }),
      /ai_budget_not_configured/,
    );
    await db.query(
      "insert into private.ai_monthly_budgets(company_id,monthly_limit_usd) values($1,5)",
      [co],
    );
    // AI reservations are atomic and shared across the company, including multiple users.
    const reserved = await call("question.ai.reserve", {
      tokenHash: memberToken,
      question: "期限は？",
      verificationKey: "test-preview-verification-20261211",
      sourceIds: chunks.map((c) => c.id),
    });
    const aiArgs = {
      tokenHash: memberToken,
      requestId: reserved.id,
      answer: "資料に基づく回答です。[1]",
      model: "gpt-5.4-mini-2026-03-17",
      inputTokens: 200,
      outputTokens: 30,
    };
    const aiAnswer = await call("question.ai.save", aiArgs);
    assert.equal(aiAnswer.mode, "generated");
    assert.equal(aiAnswer.answer, aiArgs.answer);
    assert.equal(aiAnswer.generation.inputTokens, 200);
    await assert.rejects(
      call("question.ai.save", aiArgs),
      /invalid_generation/,
    );
    const context = await call("question.context", {
      tokenHash: memberToken,
      ids: [aiAnswer.id],
      folderId: shared,
    });
    assert.equal(context[0].question, "期限は？");
    assert.deepEqual(
      await call("question.context", {
        tokenHash: foreignToken,
        ids: [aiAnswer.id],
      }),
      [],
    );
    const stale = await call("question.ai.reserve", {
      tokenHash: memberToken,
      question: "期限は？",
      verificationKey: "test-preview-verification-20261211",
      sourceIds: chunks.map((c) => c.id),
    });
    await call("page.save", {
      tokenHash: memberToken,
      id: page.id,
      version: 2,
      title: "Rule",
      body: "After",
    });
    await assert.rejects(
      call("question.ai.save", { ...aiArgs, requestId: stale.id }),
      /source_changed/,
    );
    await assert.rejects(
      call("question.ai.reserve", {
        tokenHash: ownerToken,
        question: "Rule",
        sourceIds: (
          await call("question.sources", {
            tokenHash: ownerToken,
            folderId: shared,
          })
        ).map((c) => c.id),
        verificationKey: "test-preview-verification-20261211",
      }),
      /ai_verification_limit/,
    );
    // A private reservation never grants anonymous or member table access.
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select * from private.ai_runs"),
      /permission denied/,
    );
    await db.exec("reset role");
    const freshChunks = await call("question.sources", {
      tokenHash: memberToken,
      folderId: shared,
    });
    const approvalKey = "test-additional-approval-20261214";
    await db.query(
      "insert into private.ai_verification_quotas(company_id,verification_key,max_requests,approved_ceiling_usd) values($1,$2,4,0.10)",
      [co, approvalKey],
    );
    for (let i = 0; i < 4; i++)
      await call("question.ai.reserve", {
        tokenHash: i % 2 ? ownerToken : memberToken,
        question: "Approved question",
        sourceIds: freshChunks.map((c) => c.id),
        verificationKey: approvalKey,
      });
    await assert.rejects(
      call("question.ai.reserve", {
        tokenHash: ownerToken,
        question: "Beyond approval",
        sourceIds: freshChunks.map((c) => c.id),
        verificationKey: approvalKey,
      }),
      /ai_verification_limit/,
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("update private.ai_verification_quotas set max_requests=4"),
      /permission denied/,
    );
    await db.exec("reset role");
    const totalReservations = Number(
      (
        await db.query(
          "select count(*) as n from private.ai_runs where company_id=$1",
          [co],
        )
      ).rows[0].n,
    );
    for (let i = totalReservations; i < 20; i++) {
      await db.exec(
        "delete from private.rate_limits where key like 'ai-user:%'",
      );
      await call("question.ai.reserve", {
        tokenHash: i % 2 ? ownerToken : memberToken,
        question: "Rule",
        sourceIds: freshChunks.map((c) => c.id),
      });
    }
    await db.exec("delete from private.rate_limits where key like 'ai-user:%'");
    // Normal production use continues past the old 20/day verification restriction.
    const normal = await call("question.ai.reserve", {
      tokenHash: ownerToken,
      question: "Normal production",
      sourceIds: freshChunks.map((c) => c.id),
    });
    assert.ok(normal.id);
    await assert.rejects(
      call("question.ai.reserve", {
        tokenHash: ownerToken,
        question: "Verification stays capped",
        sourceIds: freshChunks.map((c) => c.id),
        verificationKey: "another-test-verification-key",
      }),
      /ai_daily_limit/,
    );
    assert.ok(
      Number(
        (
          await db.query(
            "select charged_usd from private.ai_runs where id=$1",
            [reserved.id],
          )
        ).rows[0].charged_usd,
      ) > 0,
    );
    await db.query(
      "update private.ai_monthly_budgets set monthly_limit_usd=0.01 where company_id=$1",
      [co],
    );
    await assert.rejects(
      call("question.ai.reserve", {
        tokenHash: ownerToken,
        question: "Over monthly budget",
        sourceIds: freshChunks.map((c) => c.id),
      }),
      /ai_monthly_budget/,
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("update private.ai_monthly_budgets set monthly_limit_usd=5"),
      /permission denied/,
    );
    await db.exec("reset role");
    // A new Japan calendar month excludes last month's reservations, but caps the next one atomically.
    await db.query(
      "update private.ai_runs set created_at=(date_trunc('month',now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo')-interval '1 second' where company_id=$1",
      [co],
    );
    await db.query(
      "update private.ai_monthly_budgets set monthly_limit_usd=0.04 where company_id=$1",
      [co],
    );
    await call("question.ai.reserve", {
      tokenHash: ownerToken,
      question: "New month",
      sourceIds: freshChunks.map((c) => c.id),
    });
    await assert.rejects(
      call("question.ai.reserve", {
        tokenHash: ownerToken,
        question: "Over new month budget",
        sourceIds: freshChunks.map((c) => c.id),
      }),
      /ai_monthly_budget/,
    );
    await db.exec("set role authenticated");
    await assert.rejects(
      db.query("select private.ai_budget_check($1)", [other]),
      /budget_scope_denied/,
    );
    await db.exec("reset role");
    await db.query(
      "update private.ai_monthly_budgets set monthly_limit_usd=5 where company_id=$1",
      [co],
    );
    await assert.rejects(
      call("member.role", {
        tokenHash: memberToken,
        id: member,
        role: "owner",
      }),
      /owner_required/,
    );
    await call("member.role", {
      tokenHash: ownerToken,
      id: member,
      role: "owner",
    });
    assert.equal(
      (await call("workspace", { tokenHash: memberToken })).actor.role,
      "owner",
    );
    await call("member.role", {
      tokenHash: ownerToken,
      id: member,
      role: "member",
    });
    assert.equal(
      (await call("workspace", { tokenHash: memberToken })).pages.length,
      1,
    );
    // A failed audit INSERT must roll back the page, snapshot and source update together.
    await db.exec(
      "alter table public.access_logs add constraint reject_page_update check(action<>'pages.update') not valid",
    );
    await assert.rejects(
      call("page.save", {
        tokenHash: memberToken,
        id: page.id,
        version: 3,
        title: "Rule",
        body: "Must roll back",
      }),
      /reject_page_update/,
    );
    assert.equal(
      (await db.query("select body from public.pages where id=$1", [page.id]))
        .rows[0].body.text,
      "After",
    );
    await db.exec(
      "alter table public.access_logs drop constraint reject_page_update",
    );
    await call("session.logout", { tokenHash: memberToken });
    await assert.rejects(
      call("workspace", { tokenHash: memberToken }),
      /session_expired/,
    );
    await db.query(
      "update private.identity_links set enabled=false where user_id=$1",
      [owner],
    );
    await assert.rejects(
      call("workspace", { tokenHash: ownerToken }),
      /access_revoked/,
    );
  } finally {
    await db.close();
  }
});
