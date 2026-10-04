// ログイン・セッションの処理。DB を引数で受け取り、Next.js に依存しない（テストしやすくするため）。

import { hashPassword, randomToken, sha256, verifyPassword } from "./crypto";

export type Db = Pick<D1Database, "prepare" | "batch">;

export type User = {
  id: string;
  loginId: string;
  displayName: string;
  emoji: string;
  role: "user" | "admin";
};

type UserRow = {
  id: string;
  login_id: string;
  password_hash: string;
  display_name: string;
  emoji: string;
  role: "user" | "admin";
  status: "active" | "suspended" | "deleted";
  failed_logins: number;
  locked_until: number | null;
};

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/** セッショントークンを入れる Cookie の名前。 */
export const SESSION_COOKIE = "omusubi_session";
export const SESSION_TTL = 30 * DAY;
/** 残り期限がこれより短くなったら延長する（毎回書き込まないため）。 */
const SESSION_EXTEND_THRESHOLD = 29 * DAY;
const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION = 15 * MINUTE;

// ユーザーが存在しないときも同じ時間をかけて、ID の有無を推測されにくくする。
let dummyHash: Promise<string> | undefined;

function toUser(row: UserRow): User {
  return {
    id: row.id,
    loginId: row.login_id,
    displayName: row.display_name,
    emoji: row.emoji,
    role: row.role,
  };
}

export type LoginResult =
  | { ok: true; user: User; token: string; expiresAt: number }
  | { ok: false; reason: "invalid" | "locked" };

export async function login(db: Db, loginId: string, password: string, now = Date.now()): Promise<LoginResult> {
  const row = await db
    .prepare("SELECT * FROM users WHERE login_id = ? AND status != 'deleted'")
    .bind(loginId.trim().toLowerCase())
    .first<UserRow>();

  if (!row) {
    dummyHash ??= hashPassword("dummy-password");
    await verifyPassword(password, await dummyHash);
    return { ok: false, reason: "invalid" };
  }

  if (row.locked_until && row.locked_until > now) {
    return { ok: false, reason: "locked" };
  }

  if (!(await verifyPassword(password, row.password_hash))) {
    const failed = row.failed_logins + 1;
    const locked = failed >= MAX_FAILED_LOGINS;
    await db
      .prepare("UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?")
      .bind(locked ? 0 : failed, locked ? now + LOCK_DURATION : null, row.id)
      .run();
    return { ok: false, reason: locked ? "locked" : "invalid" };
  }

  // 停止中のユーザーは、パスワードが正しくてもログインさせない。
  if (row.status !== "active") {
    return { ok: false, reason: "invalid" };
  }

  if (row.failed_logins > 0 || row.locked_until) {
    await db.prepare("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?").bind(row.id).run();
  }

  const { token, expiresAt } = await createSession(db, row.id, now);
  return { ok: true, user: toUser(row), token, expiresAt };
}

export async function createSession(db: Db, userId: string, now = Date.now()) {
  const token = randomToken();
  const expiresAt = now + SESSION_TTL;
  await db
    .prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), userId, expiresAt, now)
    .run();
  return { token, expiresAt };
}

export type SessionInfo = { user: User; expiresAt: number; extended: boolean };

/** セッションが有効なら、そのユーザーを返す。期限が近ければ延長する。 */
export async function getSession(db: Db, token: string, now = Date.now()): Promise<SessionInfo | null> {
  const sessionId = await sha256(token);
  const row = await db
    .prepare(
      `SELECT u.*, s.expires_at AS session_expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = ?`,
    )
    .bind(sessionId)
    .first<UserRow & { session_expires_at: number }>();

  if (!row) return null;
  if (row.session_expires_at <= now || row.status !== "active") {
    await db.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
    return null;
  }

  if (row.session_expires_at - now < SESSION_EXTEND_THRESHOLD) {
    const expiresAt = now + SESSION_TTL;
    await db.prepare("UPDATE sessions SET expires_at = ? WHERE id = ?").bind(expiresAt, sessionId).run();
    return { user: toUser(row), expiresAt, extended: true };
  }
  return { user: toUser(row), expiresAt: row.session_expires_at, extended: false };
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE id = ?").bind(await sha256(token)).run();
}
