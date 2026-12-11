import { readFile, writeFile, chmod } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
if (!process.stdin.isTTY) {
  console.error("ターミナルで npm run setup:ai を実行してください");
  process.exit(1);
}
console.log(
  "upmo専用のOpenAI APIキーを設定します。実APIは呼ばず、AIは無効のまま保存します。",
);
let hidden = false;
const output = new Writable({
  write(chunk, _encoding, callback) {
    if (!hidden) process.stdout.write(chunk);
    callback();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });
const key = await new Promise((resolve) => {
  rl.question("OpenAI APIキー（入力は表示しません）: ", resolve);
  hidden = true;
});
rl.close();
process.stdout.write("\n");
if (typeof key !== "string" || !/^sk-[^\s]+$/.test(key.trim())) {
  console.error("APIキーの形式を確認してください。保存していません。");
  process.exit(1);
}
let env = await readFile(".env.local", "utf8").catch((e) => {
  if (e.code === "ENOENT") return "";
  throw e;
});
const set = (name, value) => {
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, "m");
  env = pattern.test(env)
    ? env.replace(pattern, line)
    : env.replace(/\n?$/, "\n") + line + "\n";
};
set("OPENAI_API_KEY", key.trim());
set("UPMO_AI_ENABLED", "0");
await writeFile(".env.local", env, { mode: 0o600 });
await chmod(".env.local", 0o600);
console.log(
  ".env.localに保存しました。キーは表示していません。AIは無効（UPMO_AI_ENABLED=0）です。",
);
