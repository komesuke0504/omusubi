// 最初の管理者を作成する。
//
// 使い方:
//   npm run create-admin -- --login-id <ID> --name <表示名> --emoji <絵文字> [--remote]
//
// --remote を付けると本番の D1、付けなければローカルの D1 に作成する。
// パスワードは実行中に入力する（画面には表示されない）。

import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";
import { createInterface } from "node:readline";
import { hashPassword, ulid } from "../src/server/crypto.ts";
import { validateDisplayName, validateEmoji, validateLoginId, validatePassword } from "../src/server/validation.ts";

const { values } = parseArgs({
  options: {
    "login-id": { type: "string" },
    name: { type: "string" },
    emoji: { type: "string" },
    remote: { type: "boolean", default: false },
  },
});

const loginId = values["login-id"] ?? "";
const displayName = (values.name ?? "").trim();
const emoji = values.emoji ?? "";
const target = values.remote ? "--remote" : "--local";

const errors = [validateLoginId(loginId), validateDisplayName(displayName), validateEmoji(emoji)].filter(Boolean);
if (errors.length > 0) {
  console.error(errors.join("\n"));
  console.error("\n使い方: npm run create-admin -- --login-id <ID> --name <表示名> --emoji <絵文字> [--remote]");
  process.exit(1);
}

function d1(sql: string, json = false): string {
  const args = ["wrangler", "d1", "execute", "omusubi", target, "--command", sql];
  if (json) args.push("--json");
  return execFileSync("npx", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

// 入力した文字を画面に出さずに 1 行ずつ読む。
// 行はイテレーターにためておくので、パイプで 2 行まとめて渡しても取りこぼさない。
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
(rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = () => {};
const lines = rl[Symbol.asyncIterator]();

async function promptHidden(question: string): Promise<string> {
  process.stdout.write(question);
  const { value } = await lines.next();
  process.stdout.write("\n");
  return value ?? "";
}

const existing = JSON.parse(d1("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'", true));
if (existing[0].results[0].n > 0) {
  console.error("管理者はすでに作成されています。管理者は 1 人だけの設計です。");
  process.exit(1);
}

const password = await promptHidden("パスワード: ");
const passwordError = validatePassword(password);
if (passwordError) {
  console.error(passwordError);
  process.exit(1);
}
if ((await promptHidden("パスワード（確認）: ")) !== password) {
  console.error("パスワードが一致しません");
  process.exit(1);
}
rl.close();

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
const now = Date.now();
d1(
  `INSERT INTO users (id, login_id, password_hash, display_name, emoji, role, status, created_at, updated_at)
   VALUES (${[ulid(now), loginId, await hashPassword(password), displayName, emoji].map(quote).join(", ")},
           'admin', 'active', ${now}, ${now})`,
);
console.log(`管理者「${displayName}」（${loginId}）を${values.remote ? "本番" : "ローカル"}の D1 に作成しました。`);
