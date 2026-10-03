import { beforeEach, describe, expect, it } from "vitest";
import { createSession, deleteSession, getSession, login, SESSION_TTL } from "./auth";
import { hashPassword, sha256, ulid, verifyPassword } from "./crypto";
import { createTestDb } from "./test-db";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const NOW = Date.UTC(2026, 9, 1);
const PASSWORD = "correct-horse";

let db: ReturnType<typeof createTestDb>;
let userId: string;

async function addUser(loginId: string, status = "active") {
  const id = ulid();
  db.raw
    .prepare(
      `INSERT INTO users (id, login_id, password_hash, display_name, emoji, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, loginId, await hashPassword(PASSWORD), "こめすけ", "🍙", status, NOW, NOW);
  return id;
}

beforeEach(async () => {
  db = createTestDb();
  userId = await addUser("komesuke");
});

describe("パスワード", () => {
  it("同じパスワードでも毎回違うハッシュになり、検証できる", async () => {
    const a = await hashPassword(PASSWORD);
    const b = await hashPassword(PASSWORD);
    expect(a).not.toBe(b);
    expect(await verifyPassword(PASSWORD, a)).toBe(true);
    expect(await verifyPassword("wrong-password", a)).toBe(false);
  });
});

describe("login", () => {
  it("正しい ID とパスワードでログインでき、セッションが作られる", async () => {
    const result = await login(db, "komesuke", PASSWORD, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.user).toEqual({ id: userId, loginId: "komesuke", displayName: "こめすけ", emoji: "🍙", role: "user" });
    expect(result.expiresAt).toBe(NOW + SESSION_TTL);

    const row = db.raw.prepare("SELECT * FROM sessions").get() as { id: string };
    expect(row.id).toBe(await sha256(result.token)); // 生のトークンは保存しない
  });

  it("ID の大文字・前後の空白は無視する", async () => {
    expect((await login(db, "  KomeSuke ", PASSWORD, NOW)).ok).toBe(true);
  });

  it("パスワードが違う・ID が存在しない場合は同じエラーになる", async () => {
    expect(await login(db, "komesuke", "wrong-password", NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(await login(db, "nobody", PASSWORD, NOW)).toEqual({ ok: false, reason: "invalid" });
  });

  it("5 回続けて失敗すると 15 分ロックされ、正しいパスワードでも入れない", async () => {
    for (let i = 0; i < 4; i++) {
      expect((await login(db, "komesuke", "wrong-password", NOW)).ok).toBe(false);
    }
    expect(await login(db, "komesuke", "wrong-password", NOW)).toEqual({ ok: false, reason: "locked" });
    expect(await login(db, "komesuke", PASSWORD, NOW + 14 * MINUTE)).toEqual({ ok: false, reason: "locked" });
    expect((await login(db, "komesuke", PASSWORD, NOW + 15 * MINUTE + 1)).ok).toBe(true);
  });

  it("成功すると失敗回数がリセットされる", async () => {
    for (let i = 0; i < 4; i++) await login(db, "komesuke", "wrong-password", NOW);
    expect((await login(db, "komesuke", PASSWORD, NOW)).ok).toBe(true);
    expect(await login(db, "komesuke", "wrong-password", NOW)).toEqual({ ok: false, reason: "invalid" });
  });

  it("停止・削除されたユーザーはログインできない", async () => {
    await addUser("suspended", "suspended");
    await addUser("deleted", "deleted");
    expect((await login(db, "suspended", PASSWORD, NOW)).ok).toBe(false);
    expect((await login(db, "deleted", PASSWORD, NOW)).ok).toBe(false);
  });
});

describe("getSession", () => {
  it("有効なトークンからユーザーを取得できる", async () => {
    const { token } = await createSession(db, userId, NOW);
    const session = await getSession(db, token, NOW + MINUTE);
    expect(session?.user.id).toBe(userId);
    expect(session?.extended).toBe(false);
  });

  it("知らないトークンは null", async () => {
    expect(await getSession(db, "unknown-token", NOW)).toBeNull();
  });

  it("期限切れのセッションは null になり、削除される", async () => {
    const { token } = await createSession(db, userId, NOW);
    expect(await getSession(db, token, NOW + SESSION_TTL)).toBeNull();
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM sessions").get()).toEqual({ n: 0 });
  });

  it("1 日以上たってから使うと期限が 30 日延びる", async () => {
    const { token } = await createSession(db, userId, NOW);
    const later = NOW + 2 * DAY;
    const session = await getSession(db, token, later);
    expect(session?.extended).toBe(true);
    expect(session?.expiresAt).toBe(later + SESSION_TTL);
  });

  it("ユーザーが停止されたら、既存のセッションも使えなくなる", async () => {
    const { token } = await createSession(db, userId, NOW);
    db.raw.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(userId);
    expect(await getSession(db, token, NOW)).toBeNull();
  });

  it("ログアウトでセッションが削除される", async () => {
    const { token } = await createSession(db, userId, NOW);
    await deleteSession(db, token);
    expect(await getSession(db, token, NOW)).toBeNull();
  });
});
