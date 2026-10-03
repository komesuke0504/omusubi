// 招待リンクと新規登録。

import { createSession, type Db, type User } from "./auth";
import { hashPassword, randomToken, sha256, ulid } from "./crypto";
import { validateDisplayName, validateEmoji, validateLoginId, validatePassword } from "./validation";

const DAY = 24 * 60 * 60 * 1000;
export const INVITE_TTL = 7 * DAY;

export type InviteStatus = "active" | "used" | "revoked" | "expired";

export type Invite = {
  id: string;
  memo: string | null;
  status: InviteStatus;
  expiresAt: number;
  createdAt: number;
  usedBy: { displayName: string; emoji: string } | null;
};

type InviteRow = {
  id: string;
  memo: string | null;
  expires_at: number;
  used_at: number | null;
  revoked_at: number | null;
  created_at: number;
  used_by_name: string | null;
  used_by_emoji: string | null;
};

function statusOf(row: Pick<InviteRow, "used_at" | "revoked_at" | "expires_at">, now: number): InviteStatus {
  if (row.used_at) return "used";
  if (row.revoked_at) return "revoked";
  if (row.expires_at <= now) return "expired";
  return "active";
}

/** 招待リンクを発行する。生のトークンはこの戻り値でしか得られない。 */
export async function createInvite(db: Db, adminId: string, memo: string | null, now = Date.now()) {
  const id = ulid(now);
  const token = randomToken();
  const expiresAt = now + INVITE_TTL;
  await db
    .prepare("INSERT INTO invites (id, token_hash, memo, created_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(id, await sha256(token), memo?.trim() || null, adminId, expiresAt, now)
    .run();
  return { id, token, expiresAt };
}

export async function listInvites(db: Db, now = Date.now()): Promise<Invite[]> {
  const { results } = await db
    .prepare(
      `SELECT i.id, i.memo, i.expires_at, i.used_at, i.revoked_at, i.created_at,
              u.display_name AS used_by_name, u.emoji AS used_by_emoji
         FROM invites i LEFT JOIN users u ON u.id = i.used_by
        ORDER BY i.id DESC`,
    )
    .all<InviteRow>();
  return results.map((row) => ({
    id: row.id,
    memo: row.memo,
    status: statusOf(row, now),
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    usedBy: row.used_by_name ? { displayName: row.used_by_name, emoji: row.used_by_emoji ?? "" } : null,
  }));
}

/** 未使用の招待リンクを無効化する。無効化できたら true。 */
export async function revokeInvite(db: Db, id: string, now = Date.now()): Promise<boolean> {
  const result = await db
    .prepare("UPDATE invites SET revoked_at = ? WHERE id = ? AND used_at IS NULL AND revoked_at IS NULL")
    .bind(now, id)
    .run();
  return result.meta.changes > 0;
}

/** 招待リンクが今使えるか。 */
export async function isInviteUsable(db: Db, token: string, now = Date.now()): Promise<boolean> {
  const row = await db
    .prepare("SELECT used_at, revoked_at, expires_at FROM invites WHERE token_hash = ?")
    .bind(await sha256(token))
    .first<Pick<InviteRow, "used_at" | "revoked_at" | "expires_at">>();
  return row !== null && statusOf(row, now) === "active";
}

export type SignupInput = {
  token: string;
  loginId: string;
  password: string;
  displayName: string;
  emoji: string;
};

export type SignupResult =
  | { ok: true; user: User; token: string; expiresAt: number }
  | { ok: false; reason: "invalid_input"; message: string }
  | { ok: false; reason: "invite_unusable" | "login_id_taken" };

export async function signup(db: Db, input: SignupInput, now = Date.now()): Promise<SignupResult> {
  const loginId = input.loginId.trim().toLowerCase();
  const displayName = input.displayName.trim();
  const message =
    validateLoginId(loginId) ??
    validatePassword(input.password) ??
    validateDisplayName(displayName) ??
    validateEmoji(input.emoji);
  if (message) return { ok: false, reason: "invalid_input", message };

  const tokenHash = await sha256(input.token);
  if (!(await isInviteUsable(db, input.token, now))) return { ok: false, reason: "invite_unusable" };

  const taken = await db.prepare("SELECT 1 FROM users WHERE login_id = ?").bind(loginId).first();
  if (taken) return { ok: false, reason: "login_id_taken" };

  // 同じリンクで同時に登録されても 1 人だけ成功するよう、
  // 「招待が未使用なら作成」と「招待を使用済みにする」を 1 つのトランザクションで行う。
  const user: User = { id: ulid(now), loginId, displayName, emoji: input.emoji, role: "user" };
  let results;
  try {
    results = await db.batch([
      db
        .prepare(
          `INSERT INTO users (id, login_id, password_hash, display_name, emoji, role, status, created_at, updated_at)
           SELECT ?, ?, ?, ?, ?, 'user', 'active', ?, ?
            WHERE EXISTS (SELECT 1 FROM invites
                           WHERE token_hash = ? AND used_at IS NULL AND revoked_at IS NULL AND expires_at > ?)`,
        )
        .bind(user.id, loginId, await hashPassword(input.password), displayName, input.emoji, now, now, tokenHash, now),
      db
        .prepare(
          `UPDATE invites SET used_by = ?, used_at = ?
            WHERE token_hash = ? AND used_at IS NULL AND EXISTS (SELECT 1 FROM users WHERE id = ?)`,
        )
        .bind(user.id, now, tokenHash, user.id),
    ]);
  } catch (error) {
    if (String(error).includes("UNIQUE")) return { ok: false, reason: "login_id_taken" };
    throw error;
  }
  if (results[0].meta.changes === 0) return { ok: false, reason: "invite_unusable" };

  const session = await createSession(db, user.id, now);
  return { ok: true, user, ...session };
}
