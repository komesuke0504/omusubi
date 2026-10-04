// 友だち・トーク・メッセージ。

import type { Db } from "./auth";
import { ulid } from "./crypto";
import { validateGroupName, validateMessageBody } from "./validation";

export const DELETED_USER_NAME = "退会したユーザー";
export const MESSAGE_PAGE_SIZE = 50;
/** グループの人数の上限（自分を含む）。 */
export const MAX_GROUP_MEMBERS = 50;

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
  /** text: 通常のメッセージ、system: 参加・退出などのお知らせ（userId はその操作をした人） */
  kind: "text" | "system";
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

/** 参加中なら参加した日時を返す。参加していなければ null。 */
async function joinedAt(db: Db, roomId: string, userId: string): Promise<number | null> {
  const row = await db
    .prepare("SELECT joined_at FROM room_members WHERE room_id = ? AND user_id = ? AND left_at IS NULL")
    .bind(roomId, userId)
    .first<{ joined_at: number }>();
  return row?.joined_at ?? null;
}

/**
 * 参加中のトーク一覧。1対1 はメッセージがあるものだけ。新しい順。
 * 途中から参加したグループでは、参加より前のメッセージは見えない（LINE と同じ）。
 */
export async function listRooms(db: Db, userId: string): Promise<RoomSummary[]> {
  const { results } = await db
    .prepare(
      `SELECT r.id, r.type, r.name, r.created_at, r.last_message_at,
              (SELECT COUNT(*) FROM room_members m WHERE m.room_id = r.id AND m.left_at IS NULL) AS member_count,
              (SELECT body FROM messages WHERE room_id = r.id AND created_at >= me.joined_at
                ORDER BY id DESC LIMIT 1) AS last_body,
              (SELECT created_at FROM messages WHERE room_id = r.id AND created_at >= me.joined_at
                ORDER BY id DESC LIMIT 1) AS last_at,
              me.joined_at,
              p.id AS partner_id, p.display_name AS partner_name, p.emoji AS partner_emoji, p.status AS partner_status
         FROM room_members me
         JOIN rooms r ON r.id = me.room_id
         LEFT JOIN room_members pm ON r.type = 'direct' AND pm.room_id = r.id AND pm.user_id != me.user_id
         LEFT JOIN users p ON p.id = pm.user_id
        WHERE me.user_id = ? AND me.left_at IS NULL
          AND (r.type = 'group' OR last_at IS NOT NULL)
        ORDER BY COALESCE(last_at, me.joined_at) DESC`,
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
      last_at: number | null;
      joined_at: number;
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
      lastMessage: r.last_body !== null && r.last_at ? { body: r.last_body, createdAt: r.last_at } : null,
      updatedAt: r.last_at ?? r.joined_at,
    };
  });
}

/** トークの情報。参加していなければ null。 */
export async function getRoom(db: Db, roomId: string, userId: string): Promise<RoomDetail | null> {
  if ((await joinedAt(db, roomId, userId)) === null) return null;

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
        ORDER BY m.joined_at, m.rowid`, // 同時に参加した人は追加した順（グループの作成者が先頭）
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
  kind: "text" | "system";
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
    kind: row.kind,
    body: row.body,
    createdAt: row.created_at,
    sender: { displayName: sender.displayName, emoji: sender.emoji },
  };
}

const MESSAGE_SELECT = `SELECT m.*, u.display_name, u.emoji, u.status FROM messages m JOIN users u ON u.id = m.user_id`;

/**
 * メッセージを古い順で返す。参加より前のメッセージは返さない。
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
  const since = await joinedAt(db, roomId, userId);
  if (since === null) return null;

  if (cursor.after) {
    const { results } = await db
      .prepare(`${MESSAGE_SELECT} WHERE m.room_id = ? AND m.created_at >= ? AND m.id > ? ORDER BY m.id LIMIT 500`)
      .bind(roomId, since, cursor.after)
      .all<MessageRow>();
    return { messages: results.map(toMessage), hasMore: false };
  }

  const { results } = await db
    .prepare(`${MESSAGE_SELECT} WHERE m.room_id = ? AND m.created_at >= ? AND m.id < ? ORDER BY m.id DESC LIMIT ?`)
    .bind(roomId, since, cursor.before ?? "~", MESSAGE_PAGE_SIZE + 1)
    .all<MessageRow>();
  const hasMore = results.length > MESSAGE_PAGE_SIZE;
  return { messages: results.slice(0, MESSAGE_PAGE_SIZE).reverse().map(toMessage), hasMore };
}

/** メッセージを保存する文。部屋の最終更新日時も一緒に更新する。 */
function insertMessage(db: Db, message: Omit<Message, "sender">) {
  return [
    db
      .prepare("INSERT INTO messages (id, room_id, user_id, kind, body, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(message.id, message.roomId, message.userId, message.kind, message.body, message.createdAt),
    db.prepare("UPDATE rooms SET last_message_at = ? WHERE id = ?").bind(message.createdAt, message.roomId),
  ];
}

/** 通知の文面に使うトークの情報。 */
export type RoomLabel = { type: "direct" | "group"; name: string };

export type SendResult =
  | { ok: true; message: Message; memberIds: string[]; room: RoomLabel }
  | { ok: false; reason: "not_found" | "read_only" }
  | { ok: false; reason: "invalid_input"; message: string };

export async function sendMessage(db: Db, roomId: string, userId: string, body: string, now = Date.now()): Promise<SendResult> {
  const room = await getRoom(db, roomId, userId);
  if (!room) return { ok: false, reason: "not_found" };
  if (!room.canSend) return { ok: false, reason: "read_only" };

  const text = body.trim();
  const error = validateMessageBody(text);
  if (error) return { ok: false, reason: "invalid_input", message: error };

  const sender = room.members.find((m) => m.id === userId)!;
  const message: Message = {
    id: ulid(now),
    roomId,
    userId,
    kind: "text",
    body: text,
    createdAt: now,
    sender: { displayName: sender.displayName, emoji: sender.emoji },
  };
  await db.batch(insertMessage(db, message));
  return { ok: true, message, memberIds: room.members.map((m) => m.id), room: { type: room.type, name: room.name } };
}

// ---- グループ ----

/** 有効なユーザーだけを、重複と自分を除いて返す。 */
async function activeUsers(db: Db, userIds: string[], exclude: string): Promise<Person[]> {
  const ids = [...new Set(userIds)].filter((id) => id !== exclude);
  if (ids.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT id, display_name, emoji, status FROM users
        WHERE status = 'active' AND id IN (${ids.map(() => "?").join(", ")})`,
    )
    .bind(...ids)
    .all<PersonRow>();
  return results.map(toPerson);
}

function names(people: Person[]): string {
  return people.map((p) => `${p.displayName}さん`).join("、");
}

function systemMessage(roomId: string, actor: Person, body: string, now: number): Message {
  return {
    id: ulid(now),
    roomId,
    userId: actor.id,
    kind: "system",
    body,
    createdAt: now,
    sender: { displayName: actor.displayName, emoji: actor.emoji },
  };
}

export type GroupChangeResult =
  | { ok: true; roomId: string; message: Message; memberIds: string[]; room: RoomLabel }
  | { ok: false; reason: "not_found" }
  | { ok: false; reason: "invalid_input"; message: string };

export async function createGroup(
  db: Db,
  userId: string,
  name: string,
  memberIds: string[],
  now = Date.now(),
): Promise<GroupChangeResult> {
  const groupName = name.trim();
  const nameError = validateGroupName(groupName);
  if (nameError) return { ok: false, reason: "invalid_input", message: nameError };

  const me = (await activeUsers(db, [userId], ""))[0];
  if (!me) return { ok: false, reason: "not_found" };
  const others = await activeUsers(db, memberIds, userId);
  if (others.length === 0) return { ok: false, reason: "invalid_input", message: "メンバーを 1 人以上選んでください" };
  if (others.length + 1 > MAX_GROUP_MEMBERS) {
    return { ok: false, reason: "invalid_input", message: `グループは ${MAX_GROUP_MEMBERS} 人までです` };
  }

  const roomId = ulid(now);
  const message = systemMessage(roomId, me, `${me.displayName}さんがグループ「${groupName}」を作成し、${names(others)}を招待しました`, now);
  await db.batch([
    db
      .prepare("INSERT INTO rooms (id, type, name, created_by, created_at) VALUES (?, 'group', ?, ?, ?)")
      .bind(roomId, groupName, userId, now),
    ...[me, ...others].map((u) =>
      db.prepare("INSERT INTO room_members (room_id, user_id, joined_at) VALUES (?, ?, ?)").bind(roomId, u.id, now),
    ),
    ...insertMessage(db, message),
  ]);
  return {
    ok: true,
    roomId,
    message,
    memberIds: [me.id, ...others.map((o) => o.id)],
    room: { type: "group", name: groupName },
  };
}

/** グループに招待する（承認なしで即参加）。すでに参加中の人は無視する。退出した人は再参加になる。 */
export async function inviteToGroup(
  db: Db,
  roomId: string,
  userId: string,
  userIds: string[],
  now = Date.now(),
): Promise<GroupChangeResult> {
  const room = await getRoom(db, roomId, userId);
  if (!room || room.type !== "group") return { ok: false, reason: "not_found" };

  const current = new Set(room.members.map((m) => m.id));
  const added = (await activeUsers(db, userIds, userId)).filter((u) => !current.has(u.id));
  if (added.length === 0) return { ok: false, reason: "invalid_input", message: "招待するメンバーを選んでください" };
  if (current.size + added.length > MAX_GROUP_MEMBERS) {
    return { ok: false, reason: "invalid_input", message: `グループは ${MAX_GROUP_MEMBERS} 人までです` };
  }

  const me = room.members.find((m) => m.id === userId)!;
  const message = systemMessage(roomId, me, `${me.displayName}さんが${names(added)}を招待しました`, now);
  await db.batch([
    ...added.map((u) =>
      db
        .prepare(
          `INSERT INTO room_members (room_id, user_id, joined_at) VALUES (?, ?, ?)
           ON CONFLICT (room_id, user_id) DO UPDATE SET joined_at = excluded.joined_at, left_at = NULL`,
        )
        .bind(roomId, u.id, now),
    ),
    ...insertMessage(db, message),
  ]);
  return {
    ok: true,
    roomId,
    message,
    memberIds: [...current, ...added.map((u) => u.id)],
    room: { type: "group", name: room.name },
  };
}

/** グループから退出する。お知らせは残ったメンバーに届く。 */
export async function leaveGroup(db: Db, roomId: string, userId: string, now = Date.now()): Promise<GroupChangeResult> {
  const room = await getRoom(db, roomId, userId);
  if (!room || room.type !== "group") return { ok: false, reason: "not_found" };

  const me = room.members.find((m) => m.id === userId)!;
  const message = systemMessage(roomId, me, `${me.displayName}さんが退出しました`, now);
  await db.batch([
    db.prepare("UPDATE room_members SET left_at = ? WHERE room_id = ? AND user_id = ?").bind(now, roomId, userId),
    ...insertMessage(db, message),
  ]);
  return { ok: true, roomId, message, memberIds: room.members.map((m) => m.id), room: { type: "group", name: room.name } };
}
