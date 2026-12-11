import { rpc } from "../lib/server/db";
import { AppError } from "../lib/server/config";
async function main() {
  try {
    const result = await rpc<{
      status: string;
      project: string;
      publicTables: number;
      rlsTables: number;
    }>("health");
    if (
      result.status !== "connected" ||
      result.project !== "gbbybciyupgadxfndwyy" ||
      result.publicTables !== 13 ||
      result.rlsTables !== 13
    )
      throw new Error("API baseline mismatch");
    console.log(JSON.stringify(result));
  } catch (e) {
    console.error(
      e instanceof AppError ? e.message : "API接続を確認できませんでした。",
    );
    process.exitCode = 1;
  }
}
void main();
