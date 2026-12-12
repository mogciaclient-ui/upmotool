import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initialize } from "../scripts/local-ai-fixture.mjs";
import {
  inspectDatabase,
  scan,
  saveReport,
  runSuite,
} from "../lib/local/security-scan.mjs";

test("local scanner detects disabled RLS, leaked grants, unsafe roles and disabled audit triggers", async () => {
  const db = await initialize(),
    dir = await mkdtemp(join(tmpdir(), "upmo-scan-"));
  try {
    for (const file of ["ai-verification-budget.sql", "uploads-api.sql"])
      await db.exec(await readFile("database/" + file, "utf8"));
    const baseline = await inspectDatabase(db);
    assert.equal(baseline.filter((x) => x.status !== "passed").length, 0);
    await db.exec(
      "alter table public.files disable row level security; grant select on public.pages to anon; alter role upmo_api bypassrls; alter table public.access_logs disable trigger immutable_access_log",
    );
    const findings = await inspectDatabase(db);
    for (const id of [
      "rls.files",
      "anonymous.no-table-access",
      "role.upmo_api",
      "audit.append-only",
    ])
      assert.equal(findings.find((x) => x.id === id).status, "failed");
    const report = await scan({ db, runTests: false });
    assert.equal(report.summary, "failed");
    assert.equal(
      report.checks.find((x) => x.id === "dependency-advisories").status,
      "not-run",
    );
    const path = join(dir, "report.json");
    await saveReport(report, path);
    assert.equal((await stat(path)).mode & 0o777, 0o600);
    await assert.rejects(saveReport(report, path), /EEXIST/);
    await assert.rejects(
      inspectDatabase({
        query: () => {
          throw Error("remote");
        },
      }),
      /isolated local/,
    );
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test("runner fails closed on nonzero exit and timeout without leaking child output", async () => {
  const failed = await runSuite({
    id: "failure",
    args: ["-e", "console.error('secret-test-value'); process.exit(1)"],
  });
  assert.equal(failed.status, "failed");
  assert.equal(JSON.stringify(failed).includes("secret-test-value"), false);
  const timed = await runSuite(
    { id: "timeout", args: ["-e", "setInterval(()=>{},1000)"] },
    30,
  );
  assert.equal(timed.status, "error");
});
