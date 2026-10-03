import { beforeEach, describe, expect, it } from "vitest";
import { ulid } from "./crypto";
import {
  DELETED_USER_NAME,
  getRoom,
  listFriends,
  listMessages,
  listRooms,
  MESSAGE_PAGE_SIZE,
  openDirectRoom,
  sendMessage,
} from "./rooms";
import { createTestDb } from "./test-db";

const NOW = Date.UTC(2026, 9, 1);

let db: ReturnType<typeof createTestDb>;
let hanako: string;
let taro: string;
let jiro: string;

function addUser(loginId: string, name: string, emoji: string, status = "active") {
  const id = ulid();
  db.raw
    .prepare(
      `INSERT INTO users (id, login_id, password_hash, display_name, emoji, status, created_at, updated_at)
       VALUES (?, ?, 'x', ?, ?, ?, ?, ?)`,
    )
    .run(id, loginId, name, emoji, status, NOW, NOW);
  return id;
}

async function open(a: string, b: string) {
  const result = await openDirectRoom(db, a, b, NOW);
  if (!result.ok) throw new Error("open failed");
  return result.roomId;
}

beforeEach(() => {
  db = createTestDb();
  hanako = addUser("hanako", "はなこ", "🌸");
  taro = addUser("taro", "たろう", "🐶");
  jiro = addUser("jiro", "じろう", "🐱");
  addUser("stopped", "停止中", "🐻", "suspended");
});

describe("listFriends", () => {
  it("自分と停止中のユーザーを除いた全員を返す", async () => {
    const friends = await listFriends(db, hanako);
    expect(friends.map((f) => f.displayName).sort()).toEqual(["じろう", "たろう"]);
  });
});

describe("openDirectRoom", () => {
  it("2 人につき 1 つだけ作られ、どちらから開いても同じトークになる", async () => {
    const a = await open(hanako, taro);
    const b = await open(taro, hanako);
    expect(a).toBe(b);
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM rooms").get()).toEqual({ n: 1 });
    expect(db.raw.prepare("SELECT COUNT(*) AS n FROM room_members").get()).toEqual({ n: 2 });
  });

  it("自分自身・存在しない・停止中の相手とは開けない", async () => {
    const stopped = (db.raw.prepare("SELECT id FROM users WHERE login_id = 'stopped'").get() as { id: string }).id;
    for (const partner of [hanako, "unknown", stopped]) {
      expect(await openDirectRoom(db, hanako, partner, NOW)).toEqual({ ok: false, reason: "invalid_partner" });
    }
  });
});

describe("メッセージ", () => {
  it("送ったメッセージを参加者が読める", async () => {
    const roomId = await open(hanako, taro);
    const sent = await sendMessage(db, roomId, hanako, "  こんにちは  ", NOW);
    expect(sent).toMatchObject({ ok: true, message: { body: "こんにちは", sender: { displayName: "はなこ", emoji: "🌸" } } });

    const result = await listMessages(db, roomId, taro);
    expect(result?.messages.map((m) => m.body)).toEqual(["こんにちは"]);
  });

  it("参加していないトークは読めず、送れない", async () => {
    const roomId = await open(hanako, taro);
    expect(await listMessages(db, roomId, jiro)).toBeNull();
    expect(await getRoom(db, roomId, jiro)).toBeNull();
    expect(await sendMessage(db, roomId, jiro, "のぞき", NOW)).toEqual({ ok: false, reason: "not_found" });
  });

  it("空・2000 文字を超えるメッセージは送れない", async () => {
    const roomId = await open(hanako, taro);
    expect(await sendMessage(db, roomId, hanako, "   ", NOW)).toMatchObject({ ok: false, reason: "invalid_input" });
    expect(await sendMessage(db, roomId, hanako, "あ".repeat(2001), NOW)).toMatchObject({ ok: false, reason: "invalid_input" });
    expect((await sendMessage(db, roomId, hanako, "あ".repeat(2000), NOW)).ok).toBe(true);
  });

  it("50 件ずつさかのぼれて、after で差分だけ取れる", async () => {
    const roomId = await open(hanako, taro);
    for (let i = 1; i <= 120; i++) await sendMessage(db, roomId, hanako, `#${i}`, NOW + i);

    const latest = (await listMessages(db, roomId, hanako))!;
    expect(latest.messages).toHaveLength(MESSAGE_PAGE_SIZE);
    expect(latest.messages[0].body).toBe("#71");
    expect(latest.messages.at(-1)!.body).toBe("#120");
    expect(latest.hasMore).toBe(true);

    const older = (await listMessages(db, roomId, hanako, { before: latest.messages[0].id }))!;
    expect(older.messages.map((m) => m.body).slice(0, 2)).toEqual(["#21", "#22"]);
    const oldest = (await listMessages(db, roomId, hanako, { before: older.messages[0].id }))!;
    expect(oldest.messages).toHaveLength(20);
    expect(oldest.hasMore).toBe(false);

    const diff = (await listMessages(db, roomId, hanako, { after: latest.messages.at(-3)!.id }))!;
    expect(diff.messages.map((m) => m.body)).toEqual(["#119", "#120"]);
  });

  it("相手が停止・削除されたら閲覧のみになり、削除されたら「退会したユーザー」と表示する", async () => {
    const roomId = await open(hanako, taro);
    await sendMessage(db, roomId, taro, "またね", NOW);

    db.raw.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(taro);
    expect((await getRoom(db, roomId, hanako))?.canSend).toBe(false);
    expect(await sendMessage(db, roomId, hanako, "おーい", NOW)).toEqual({ ok: false, reason: "read_only" });

    db.raw.prepare("UPDATE users SET status = 'deleted' WHERE id = ?").run(taro);
    const room = await getRoom(db, roomId, hanako);
    expect(room?.name).toBe(DELETED_USER_NAME);
    const { messages } = (await listMessages(db, roomId, hanako))!;
    expect(messages[0].sender.displayName).toBe(DELETED_USER_NAME);
  });
});

describe("listRooms", () => {
  it("メッセージのある 1対1 だけを、新しい順に、相手の名前で返す", async () => {
    const withTaro = await open(hanako, taro);
    const withJiro = await open(hanako, jiro);
    await open(taro, jiro); // はなこは参加していない
    expect(await listRooms(db, hanako)).toEqual([]); // まだメッセージがない

    await sendMessage(db, withTaro, taro, "おはよう", NOW + 1);
    await sendMessage(db, withJiro, hanako, "やあ", NOW + 2);

    const rooms = await listRooms(db, hanako);
    expect(rooms.map((r) => [r.name, r.emoji, r.lastMessage?.body])).toEqual([
      ["じろう", "🐱", "やあ"],
      ["たろう", "🐶", "おはよう"],
    ]);

    await sendMessage(db, withTaro, hanako, "おそよう", NOW + 3);
    expect((await listRooms(db, hanako))[0]).toMatchObject({ name: "たろう", lastMessage: { body: "おそよう", createdAt: NOW + 3 } });
  });
});
