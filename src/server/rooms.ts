// 友だち・トーク・メッセージ。

import type { Db } from "./auth";
import { ulid } from "./crypto";
import { validateMessageBody } from "./validation";

export const DELETED_USER_NAME = "退会したユーザー";
export const MESSAGE_PAGE_SIZE = 50;

type Person = { id: string; displayName: string; emoji: string; active: boolean };

export type Friend = Omit<Person, "active">;

export type RoomSummary = {
  id: string;
  type: "direct" | "group";
  name: string;
  emoji: string;
  memberCount: number;
  lastMessage: { body: string; createdAt: number } | null;
  updatedAt: number;
};

export type RoomDetail = {
  id: string;
  type: "direct" | "group";
  name: string;
  emoji: string;
  members: Person[];
  /** 1対1 の相手が停止・削除されていると送信できない。 */
  canSend: boolean;
};

export type Message = {
  id: string;
  roomId: string;
  userId: string;
  body: string;
  createdAt: number;
  sender: { displayName: string; emoji: string };
};

type PersonRow = { id: string; display_name: string; emoji: string; status: string };

function toPerson(row: PersonRow): Person {
  const deleted = row.status === "deleted";
  return {
    id: row.id,
    displayName: deleted ? DELETED_USER_NAME : row.display_name,
    emoji: deleted ? "👤" : row.emoji,
    active: row.status === "active",
  };
}

/** 友だち一覧（自分以外の有効なユーザー）。 */
export async function listFriends(db: Db, userId: string): Promise<Friend[]> {
  const { results } = await db
    .prepare(
      `SELECT id, display_name, emoji FROM users
        WHERE status = 'active' AND id != ?
        ORDER BY display_name`,
    )
    .bind(userId)
    .all<{ id: string; display_name: string; emoji: string }>();
  return results.map((r) => ({ id: r.id, displayName: r.display_name, emoji: r.emoji }));
}

export type OpenDirectResult = { ok: true; roomId: string } | { ok: false; reason: "invalid_partner" };

/** 相手との 1対1 トークを返す。まだなければ作る。 */
export async function openDirectRoom(db: Db, userId: string, partnerId: string, now = Date.now()): Promise<OpenDirectResult> {
  if (userId === partnerId) return { ok: false, reason: "invalid_partner" };
  const partner = await db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'").bind(partnerId).first();
  if (!partner) return { ok: false, reason: "invalid_partner" };

  const directKey = [userId, partnerId].sort().join(":");
  const existing = await db.prepare("SELECT id FROM rooms WHERE direct_key = ?").bind(directKey).first<{ id: string }>();
  if (existing) return { ok: true, roomId: existing.id };

  const roomId = ulid(now);
  // 同時に開かれても 1 つだけ作られるよう、direct_key の重複は無視して作り直した部屋を読み直す。
  await db.batch([
    db
      .prepare("INSERT OR IGNORE INTO rooms (id, type, direct_key, created_by, created_at) VALUES (?, 'direct', ?, ?, ?)")
      .bind(roomId, directKey, userId, now),
    db
      .prepare(
        `INSERT OR IGNORE INTO room_members (room_id, user_id, joined_at)
         SELECT id, ?, ? FROM rooms WHERE direct_key = ?`,
      )
      .bind(userId, now, directKey),
    db
      .prepare(
        `INSERT OR IGNORE INTO room_members (room_id, user_id, joined_at)
         SELECT id, ?, ? FROM rooms WHERE direct_key = ?`,
      )
      .bind(partnerId, now, directKey),
  ]);
  const created = await db.prepare("SELECT id FROM rooms WHERE direct_key = ?").bind(directKey).first<{ id: string }>();
  return { ok: true, roomId: created!.id };
}

async function isMember(db: Db, roomId: string, userId: string): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 FROM room_members WHERE room_id = ? AND user_id = ? AND left_at IS NULL")
    .bind(roomId, userId)
    .first();
  return row !== null;
}

/** 参加中のトーク一覧。1対1 はメッセージがあるものだけ。新しい順。 */
export async function listRooms(db: Db, userId: string): Promise<RoomSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT r.id, r.type, r.name, r.created_at, r.last_message_at,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id AND m.left_at IS NULL) AS member_count,
              (SELECT body FROM messages WHERE room_id = r.id ORDER BY id DESC LIMIT 1) AS last_body,
              p.id AS partner_id, p.display_name AS partner_name, p.emoji AS partner_emoji, p.status AS partner_status
         FROM room_members me
         JOIN rooms r ON r.id = me.room_id
         LEFT JOIN room_members pm ON r.type = 'direct' AND pm.room_id = r.id AND pm.user_id != me.user_id
         LEFT JOIN users p ON p.id = pm.user_id
        WHERE me.user_id = ? AND me.left_at IS NULL
          AND (r.type = 'group' OR r.last_message_at IS NOT NULL)
        ORDER BY COALESCE(r.last_message_at, r.created_at) DESC`,
    )
    .bind(userId)
    .all<{
      id: string;
      type: "direct" | "group";
      name: string | null;
      created_at: number;
      last_message_at: number | null;
      member_count: number;
      last_body: string | null;
      partner_id: string | null;
      partner_name: string | null;
      partner_emoji: string | null;
      partner_status: string | null;
    }>();

  return results.map((r) => {
    const partner =
      r.type === "direct" && r.partner_id
        ? toPerson({ id: r.partner_id, display_name: r.partner_name!, emoji: r.partner_emoji!, status: r.partner_status! })
        : null;
    return {
      id: r.id,
      type: r.type,
      name: partner?.displayName ?? r.name ?? "",
      emoji: partner?.emoji ?? "👥",
      memberCount: r.member_count,
      lastMessage: r.last_body !== null && r.last_message_at ? { body: r.last_body, createdAt: r.last_message_at } : null,
      updatedAt: r.last_message_at ?? r.created_at,
    };
  });
}

/** トークの情報。参加していなければ null。 */
export async function getRoom(db: Db, roomId: string, userId: string): Promise<RoomDetail | null> {
  if (!(await isMember(db, roomId, userId))) return null;

  const room = await db
    .prepare("SELECT id, type, name FROM rooms WHERE id = ?")
    .bind(roomId)
    .first<{ id: string; type: "direct" | "group"; name: string | null }>();
  if (!room) return null;

  const { results } = await db
    .prepare(
      `SELECT u.id, u.display_name, u.emoji, u.status
         FROM room_members m JOIN users u ON u.id = m.user_id
        WHERE m.room_id = ? AND m.left_at IS NULL
        ORDER BY m.joined_at`,
    )
    .bind(roomId)
    .all<PersonRow>();
  const members = results.map(toPerson);

  if (room.type === "direct") {
    const partner = members.find((m) => m.id !== userId);
    return {
      id: room.id,
      type: room.type,
      name: partner?.displayName ?? DELETED_USER_NAME,
      emoji: partner?.emoji ?? "👤",
      members,
      canSend: partner?.active ?? false,
    };
  }
  return { id: room.id, type: room.type, name: room.name ?? "", emoji: "👥", members, canSend: true };
}

type MessageRow = {
  id: string;
  room_id: string;
  user_id: string;
  body: string;
  created_at: number;
  display_name: string;
  emoji: string;
  status: string;
};

function toMessage(row: MessageRow): Message {
  const sender = toPerson({ id: row.user_id, display_name: row.display_name, emoji: row.emoji, status: row.status });
  return {
    id: row.id,
    roomId: row.room_id,
    userId: row.user_id,
    body: row.body,
    createdAt: row.created_at,
    sender: { displayName: sender.displayName, emoji: sender.emoji },
  };
}

const MESSAGE_SELECT = `SELECT m.*, u.display_name, u.emoji, u.status FROM messages m JOIN users u ON u.id = m.user_id`;

/**
 * メッセージを古い順で返す。
 * - 指定なし: 最新の 50 件
 * - before: その ID より前の 50 件（さかのぼり）
 * - after: その ID より後のすべて（再接続時などの差分）
 * 参加していなければ null。
 */
export async function listMessages(
  db: Db,
  roomId: string,
  userId: string,
  cursor: { before?: string; after?: string } = {},
): Promise<{ messages: Message[]; hasMore: boolean } | null> {
  if (!(await isMember(db, roomId, userId))) return null;

  if (cursor.after) {
    const { results } = await db
      .prepare(`${MESSAGE_SELECT} WHERE m.room_id = ? AND m.id > ? ORDER BY m.id LIMIT 500`)
      .bind(roomId, cursor.after)
      .all<MessageRow>();
    return { messages: results.map(toMessage), hasMore: false };
  }

  const { results } = await db
    .prepare(`${MESSAGE_SELECT} WHERE m.room_id = ? AND m.id < ? ORDER BY m.id DESC LIMIT ?`)
    .bind(roomId, cursor.before ?? "~", MESSAGE_PAGE_SIZE + 1)
    .all<MessageRow>();
  const hasMore = results.length > MESSAGE_PAGE_SIZE;
  return { messages: results.slice(0, MESSAGE_PAGE_SIZE).reverse().map(toMessage), hasMore };
}

export type SendResult =
  | { ok: true; message: Message; memberIds: string[] }
  | { ok: false; reason: "not_found" | "read_only" }
  | { ok: false; reason: "invalid_input"; message: string };

export async function sendMessage(db: Db, roomId: string, userId: string, body: string, now = Date.now()): Promise<SendResult> {
  const room = await getRoom(db, roomId, userId);
  if (!room) return { ok: false, reason: "not_found" };
  if (!room.canSend) return { ok: false, reason: "read_only" };

  const text = body.trim();
  const error = validateMessageBody(text);
  if (error) return { ok: false, reason: "invalid_input", message: error };

  const id = ulid(now);
  await db.batch([
    db
      .prepare("INSERT INTO messages (id, room_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, roomId, userId, text, now),
    db.prepare("UPDATE rooms SET last_message_at = ? WHERE id = ?").bind(now, roomId),
  ]);
  const sender = room.members.find((m) => m.id === userId)!;
  return {
    ok: true,
    message: { id, roomId, userId, body: text, createdAt: now, sender: { displayName: sender.displayName, emoji: sender.emoji } },
    memberIds: room.members.map((m) => m.id),
  };
}
