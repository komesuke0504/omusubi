// 通知の購読の保存と、新着メッセージの通知。

import type { Db } from "./auth";
import { ulid } from "./crypto";
import type { Message } from "./rooms";
import { sendPush, type PushSubscriptionKeys, type VapidKeys } from "./webpush";

const BODY_MAX_LENGTH = 100;

/** 端末の購読を保存する。同じ端末で別の人がログインし直したら、その人の購読に付け替える。 */
export async function saveSubscription(db: Db, userId: string, sub: PushSubscriptionKeys, now = Date.now()) {
  await db
    .prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    )
    .bind(ulid(now), userId, sub.endpoint, sub.p256dh, sub.auth, now)
    .run();
}

/** 自分の端末の購読を消す（通知をオフにしたとき・ログアウトしたとき）。 */
export async function deleteSubscription(db: Db, userId: string, endpoint: string) {
  await db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").bind(userId, endpoint).run();
}

async function listSubscriptions(db: Db, userIds: string[]): Promise<PushSubscriptionKeys[]> {
  if (userIds.length === 0) return [];
  const { results } = await db
    .prepare(
      `SELECT s.endpoint, s.p256dh, s.auth FROM push_subscriptions s JOIN users u ON u.id = s.user_id
        WHERE u.status = 'active' AND s.user_id IN (${userIds.map(() => "?").join(", ")})`,
    )
    .bind(...userIds)
    .all<PushSubscriptionKeys>();
  return results;
}

export type PushPayload = {
  title: string;
  body: string;
  /** 通知をタップしたときに開く画面 */
  url: string;
  /** 同じトークの通知はまとめる */
  tag: string;
};

function truncate(text: string): string {
  const chars = [...text];
  return chars.length > BODY_MAX_LENGTH ? `${chars.slice(0, BODY_MAX_LENGTH).join("")}…` : text;
}

/** 通知の文面。1対1 は「送った人: 本文」、グループは「グループ名」と「送った人: 本文」。 */
export function buildPayload(message: Message, room: { type: "direct" | "group"; name: string }): PushPayload {
  const url = `/rooms/${message.roomId}`;
  const tag = `room-${message.roomId}`;
  if (message.kind === "system") {
    return { title: room.type === "group" ? room.name : "お結び", body: truncate(message.body), url, tag };
  }
  if (room.type === "group") {
    return { title: room.name, body: truncate(`${message.sender.displayName}: ${message.body}`), url, tag };
  }
  return { title: message.sender.displayName, body: truncate(message.body), url, tag };
}

/**
 * 通知する相手。送った本人と、そのトークを今まさに画面に開いている人には送らない。
 */
export function recipients(memberIds: string[], senderId: string, viewerIds: string[]): string[] {
  const skip = new Set([senderId, ...viewerIds]);
  return [...new Set(memberIds)].filter((id) => !skip.has(id));
}

/** 通知を送り、無効になった購読は消す。 */
export async function notify(db: Db, userIds: string[], payload: PushPayload, vapid: VapidKeys): Promise<void> {
  const subscriptions = await listSubscriptions(db, userIds);
  await Promise.all(
    subscriptions.map(async (sub) => {
      const result = await sendPush(sub, payload, vapid).catch((error) => {
        console.error("push failed", error);
        return "failed" as const;
      });
      if (result === "gone") {
        await db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(sub.endpoint).run();
      }
    }),
  );
}
