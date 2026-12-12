import { readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

import { contentSecurityPolicy } from "../content-security-policy.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const REQUIRED_TABLES = [
  "companies",
  "users",
  "folders",
  "files",
  "file_versions",
  "pages",
  "page_versions",
  "file_chunks",
  "questions",
  "access_logs",
  "backups",
  "scans",
  "settings",
];
export async function inspectDatabase(db) {
  if (!(db instanceof PGlite))
    throw Error("Only isolated local PGlite databases may be inspected");
  const findings = [];
  const add = (id, passed, detail) =>
    findings.push({ id, status: passed ? "passed" : "failed", detail });
  const tables = (
    await db.query(
      "select c.relname,c.relrowsecurity,(select count(*)::int from pg_policy p where p.polrelid=c.oid) policies from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'",
    )
  ).rows;
  for (const table of REQUIRED_TABLES) {
    const row = tables.find((r) => r.relname === table);
    add(
      `rls.${table}`,
      Boolean(row?.relrowsecurity && row?.policies > 0),
      "Table must exist with RLS enabled and at least one policy",
    );
  }
  const roles = (
    await db.query(
      "select rolname,rolcanlogin,rolsuper,rolbypassrls from pg_roles where rolname in ('upmo_api','upmo_runtime')",
    )
  ).rows;
  for (const name of ["upmo_api", "upmo_runtime"]) {
    const row = roles.find((r) => r.rolname === name);
    add(
      `role.${name}`,
      Boolean(row && !row.rolcanlogin && !row.rolsuper && !row.rolbypassrls),
      "Internal role must not log in, be superuser or bypass RLS",
    );
  }
  const trigger = (
    await db.query(
      "select tgenabled from pg_trigger where tgrelid='public.access_logs'::regclass and tgname='immutable_access_log' and not tgisinternal",
    )
  ).rows[0];
  add(
    "audit.append-only",
    Boolean(trigger && ["O", "A"].includes(trigger.tgenabled)),
    "Audit immutability trigger must be enabled",
  );
  const blobs = (
    await db.query(
      "select relrowsecurity,relforcerowsecurity from pg_class where oid=to_regclass('private.file_blobs')",
    )
  ).rows[0];
  add(
    "uploads.private-rls",
    Boolean(blobs?.relrowsecurity && blobs?.relforcerowsecurity),
    "Original uploads require forced row-level security",
  );
  const exposed = [];
  for (const table of REQUIRED_TABLES) {
    for (const privilege of [
      "SELECT",
      "INSERT",
      "UPDATE",
      "DELETE",
      "TRUNCATE",
    ]) {
      const row = (
        await db.query("select has_table_privilege('anon',$1,$2) allowed", [
          `public.${table}`,
          privilege,
        ])
      ).rows[0];
      if (row.allowed) exposed.push(`${table}:${privilege}`);
    }
  }
  add(
    "anonymous.no-table-access",
    exposed.length === 0,
    exposed.length
      ? `Unexpected privileges: ${exposed.join(", ")}`
      : "Anonymous role has no direct table access",
  );
  return findings;
}
const SUITES = [
  { id: "tenant-isolation", args: ["--test", "tests/rls.test.mjs"] },
  {
    id: "audited-api",
    args: ["--test", "tests/api.test.mjs", "tests/rest-api.test.mjs"],
  },
  {
    id: "server-and-upload-security",
    args: [
      "--conditions=react-server",
      "--import",
      "tsx",
      "--test",
      "tests/server.test.ts",
      "tests/csp.test.ts",
      "tests/rpc-client.test.ts",
      "tests/uploads.test.ts",
    ],
  },
];
export function runSuite(suite, timeoutMs = 90000) {
  return new Promise((resolveResult) => {
    // Explicit, minimal environment. Never inherit provider keys, DB URLs or NODE_OPTIONS.
    const env = {
      PATH: process.env.PATH,
      TMPDIR: process.env.TMPDIR,
      HOME: process.env.HOME,
      NODE_ENV: "test",
      UPMO_AI_ENABLED: "0",
      UPMO_KAGIMO_ENABLED: "0",
    };
    const child = spawn(process.execPath, suite.args, {
      cwd: ROOT,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    });
    let bytes = 0,
      settled = false,
      timedOut = false;
    const finish = (status, detail) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveResult({ id: suite.id, status, detail });
    };
    // Discard output: assertions might contain secrets or fixture values. Reports only expose status.
    const consume = (data) => {
      bytes += data.length;
      if (bytes > 1024 * 1024) {
        child.kill("SIGKILL");
        finish("error", "Test output exceeded limit");
      }
    };
    child.stdout.on("data", consume);
    child.stderr.on("data", consume);
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.on("error", () =>
      finish("error", "Could not start local verification"),
    );
    child.on("close", (code) =>
      finish(
        timedOut ? "error" : code === 0 ? "passed" : "failed",
        timedOut
          ? "Local test timed out"
          : code === 0
            ? "Local regression tests passed"
            : `Local tests exited with code ${code}; run the suite directly for details`,
      ),
    );
  });
}
export async function scan({ db, runTests = true } = {}) {
  const checks = [];
  try {
    checks.push(...(await inspectDatabase(db)));
  } catch {
    checks.push({
      id: "database.inspection",
      status: "error",
      detail: "Local database inspection did not complete",
    });
  }
  const config = await readFile(resolve(ROOT, "next.config.ts"), "utf8");
  for (const [id, token] of [
    ["headers.nosniff", "nosniff"],
    ["headers.frames", "DENY"],
    ["headers.referrer", "strict-origin-when-cross-origin"],
  ])
    checks.push({
      id,
      status: config.includes(token) ? "passed" : "failed",
      detail:
        "Static header configuration check; runtime verification is not included",
    });
  const productionPolicy = contentSecurityPolicy("A".repeat(32), false);
  const scripts = productionPolicy
    .split(";")
    .find((value) => value.trim().startsWith("script-src "));
  const proxy = await readFile(resolve(ROOT, "proxy.ts"), "utf8");
  checks.push({
    id: "csp.script-policy",
    status:
      scripts.includes("'nonce-") &&
      !/unsafe-(?:eval|inline)/.test(scripts) &&
      proxy.includes('headers.set("Content-Security-Policy", policy)')
        ? "passed"
        : "failed",
    detail:
      "Production script policy requires nonces and prohibits unsafe-inline/unsafe-eval; runtime regression is checked separately",
  });
  if (runTests) for (const suite of SUITES) checks.push(await runSuite(suite));
  checks.push({
    id: "dependency-advisories",
    status: "not-run",
    detail:
      "Online vulnerability databases are not queried; dependency CVEs are not assessed offline",
  });
  return {
    format: 1,
    createdAt: new Date().toISOString(),
    scope: "isolated-local-fixture",
    networkScanning: false,
    summary: checks.some((c) => ["failed", "error"].includes(c.status))
      ? "failed"
      : checks.some((c) => c.status === "warning")
        ? "warning"
        : "passed",
    checks,
  };
}
export async function saveReport(report, path) {
  await writeFile(path, JSON.stringify(report, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
}
