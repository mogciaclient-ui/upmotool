import { initialize } from "./local-ai-fixture.mjs";
import { readFile } from "node:fs/promises";
import { scan, saveReport } from "../lib/local/security-scan.mjs";

// No URL, credentials, dotenv, HTTP requests or production database adapter.
const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== "--output") {
  console.error(
    "Usage: node scripts/local-security-scan.mjs --output /private/tmp/upmo-security-report.json",
  );
  process.exitCode = 2;
} else {
  let db;
  try {
    db = await initialize();
    for (const file of ["ai-verification-budget.sql", "uploads-api.sql"])
      await db.exec(
        await readFile(new URL("../database/" + file, import.meta.url), "utf8"),
      );
    const report = await scan({ db });
    await saveReport(report, args[1]);
    const counts = Object.fromEntries(
      ["passed", "warning", "failed", "error", "not-run"].map((status) => [
        status,
        report.checks.filter((c) => c.status === status).length,
      ]),
    );
    console.log(
      JSON.stringify(
        { summary: report.summary, counts, report: args[1] },
        null,
        2,
      ),
    );
    if (report.summary === "failed") process.exitCode = 1;
  } catch {
    console.error("Local scan failed; no success result was recorded.");
    process.exitCode = 1;
  } finally {
    await db?.close();
  }
}
