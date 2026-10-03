import { beforeEach, describe, expect, it } from "vitest";
import { getSession, login } from "./auth";
import { hashPassword, ulid } from "./crypto";
import { createInvite, INVITE_TTL, isInviteUsable, listInvites, revokeInvite, signup, type SignupInput } from "./invites";
import { createTestDb } from "./test-db";

const NOW = Date.UTC(2026, 9, 1);

let db: ReturnType<typeof createTestDb>;
let adminId: string;

beforeEach(async () => {
  db = createTestDb();
  adminId = ulid();
  db.raw
    .prepare(
      `INSERT INTO users (id, login_id, password_hash, display_name, emoji, role, created_at, updated_at)
       VALUES (?, 'admin', ?, '管理者', '🍙', 'admin', ?, ?)`,
    )
    .run(adminId, await hashPassword("admin-password"), NOW, NOW);
});

function input(token: string, overrides: Partial<SignupInput> = {}): SignupInput {
  return { token, loginId: "hanako", password: "hanako-password", displayName: "はなこ", emoji: "🌸", ...overrides };
}

describe("招待リンク", () => {
  it("発行したリンクは 7 日間使える", async () => {
    const { token } = await createInvite(db, adminId, "母", NOW);
    expect(await isInviteUsable(db, token, NOW + INVITE_TTL - 1)).toBe(true);
    expect(await isInviteUsable(db, token, NOW + INVITE_TTL)).toBe(false);
    expect(await isInviteUsable(db, "unknown", NOW)).toBe(false);
  });

  it("一覧で状態がわかる", async () => {
    const used = await createInvite(db, adminId, "使用済み", NOW);
    const revoked = await createInvite(db, adminId, "無効化", NOW + 1);
    await createInvite(db, adminId, "  ", NOW + 2);
    await signup(db, input(used.token), NOW);
    await revokeInvite(db, revoked.id, NOW);

    const invites = await listInvites(db, NOW);
    expect(invites.map((i) => [i.memo, i.status])).toEqual([
      [null, "active"], // 空白だけのメモは null
      ["無効化", "revoked"],
      ["使用済み", "used"],
    ]);
    expect(invites[2].usedBy).toEqual({ displayName: "はなこ", emoji: "🌸" });
    expect((await listInvites(db, NOW + INVITE_TTL + 10))[0].status).toBe("expired");
  });

  it("使用済みのリンクは無効化できない", async () => {
    const { id, token } = await createInvite(db, adminId, null, NOW);
    await signup(db, input(token), NOW);
    expect(await revokeInvite(db, id, NOW)).toBe(false);
  });
});

describe("signup", () => {
  it("招待リンクで登録でき、そのままログイン状態になる", async () => {
    const { token } = await createInvite(db, adminId, null, NOW);
    const result = await signup(db, input(token, { loginId: " Hanako ", displayName: " はなこ " }), NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.user).toMatchObject({ loginId: "hanako", displayName: "はなこ", emoji: "🌸", role: "user" });
    expect((await getSession(db, result.token, NOW))?.user.id).toBe(result.user.id);
    expect((await login(db, "hanako", "hanako-password", NOW)).ok).toBe(true);
  });

  it("同じリンクは 2 回使えない", async () => {
    const { token } = await createInvite(db, adminId, null, NOW);
    expect((await signup(db, input(token), NOW)).ok).toBe(true);
    expect(await signup(db, input(token, { loginId: "taro" }), NOW)).toEqual({ ok: false, reason: "invite_unusable" });
  });

  it("無効化・期限切れのリンクでは登録できず、ユーザーも作られない", async () => {
    const revoked = await createInvite(db, adminId, null, NOW);
    await revokeInvite(db, revoked.id, NOW);
    const expired = await createInvite(db, adminId, null, NOW);

    expect(await signup(db, input(revoked.token), NOW)).toEqual({ ok: false, reason: "invite_unusable" });
    expect(await signup(db, input(expired.token), NOW + INVITE_TTL)).toEqual({ ok: false, reason: "invite_unusable" });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM users").get()).toEqual({ n: 1 });
  });

  it("使われているユーザー ID では登録できず、リンクは使える状態のまま", async () => {
    const { token } = await createInvite(db, adminId, null, NOW);
    expect(await signup(db, input(token, { loginId: "admin" }), NOW)).toEqual({ ok: false, reason: "login_id_taken" });
    expect(await isInviteUsable(db, token, NOW)).toBe(true);
  });

  it("入力が不正なら理由を返す", async () => {
    const { token } = await createInvite(db, adminId, null, NOW);
    const result = await signup(db, input(token, { password: "short" }), NOW);
    expect(result).toEqual({ ok: false, reason: "invalid_input", message: "パスワードは 8〜128 文字にしてください" });
  });
});
