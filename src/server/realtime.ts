// Next.js 側から、リアルタイム配信（Hub）とスマホへの通知（Web Push）を送る。

import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { ServerEvent } from "@/realtime/events";
import { buildPayload, notify, recipients } from "./push";
import type { Message, RoomLabel } from "./rooms";
import type { VapidKeys } from "./webpush";

/** `next dev` では Durable Object を使えないので配信しない（ブラウザは定期取得に切り替わる）。 */
const hubAvailable = process.env.NODE_ENV !== "development";

async function context() {
  const { env, ctx } = await getCloudflareContext({ async: true });
  return { env, ctx, hub: hubAvailable ? env.HUB.get(env.HUB.idFromName("global")) : null };
}

/** 通知の鍵。設定されていなければ通知は送らない。 */
export function vapidKeys(env: CloudflareEnv): VapidKeys | null {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return null;
  return { publicKey: VAPID_PUBLIC_KEY, privateKeyJwk: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT };
}

/**
 * ユーザーにイベントを配信する。配信の完了は待たずにレスポンスを返す。
 * 配信に失敗しても、データは D1 に保存済みなので、ブラウザは再接続時に取り直せる。
 */
export async function publish(userIds: string[], event: ServerEvent): Promise<void> {
  const { ctx, hub } = await context();
  if (!hub) return;
  ctx.waitUntil(hub.notify(userIds, event).catch((error) => console.error("publish failed", error)));
}

type Delivery = { message: Message; memberIds: string[]; room: RoomLabel };

/** 新着を、トークを開いていない参加者のスマホなどに通知する。レスポンスは待たせない。 */
async function pushNotification({ message, memberIds, room }: Delivery): Promise<void> {
  const { env, ctx, hub } = await context();
  const vapid = vapidKeys(env);
  if (!vapid) return;
  ctx.waitUntil(
    (async () => {
      const viewers = hub ? await hub.viewers(message.roomId, memberIds).catch(() => []) : [];
      const to = recipients(memberIds, message.userId, viewers);
      if (to.length > 0) await notify(env.DB, to, buildPayload(message, room), vapid);
    })().catch((error) => console.error("push failed", error)),
  );
}

/** 新しいメッセージを、参加者の画面に届け、通知も送る。 */
export async function deliverMessage(delivery: Delivery): Promise<void> {
  await publish(delivery.memberIds, { type: "message.created", message: delivery.message });
  await pushNotification(delivery);
}

/**
 * グループの作成・招待・退出を、関係するメンバーに知らせる（お知らせメッセージと一覧の更新）。
 * 作成・招待は通知も送る。退出は通知しない。
 */
export async function deliverGroupChange(change: Delivery & { roomId: string }, options: { push: boolean }) {
  await publish(change.memberIds, { type: "message.created", message: change.message });
  await publish(change.memberIds, { type: "room.updated", roomId: change.roomId });
  if (options.push) await pushNotification(change);
}
