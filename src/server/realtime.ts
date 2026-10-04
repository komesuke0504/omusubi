// Next.js 側から Hub（リアルタイム配信）にイベントを送る。

import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { ServerEvent } from "@/realtime/events";
import type { Message } from "./rooms";

/**
 * ユーザーにイベントを配信する。配信の完了は待たずにレスポンスを返す。
 * 配信に失敗しても、データは D1 に保存済みなので、ブラウザは再接続時に取り直せる。
 */
export async function publish(userIds: string[], event: ServerEvent): Promise<void> {
  // `next dev` では Durable Object を使えないので配信しない（ブラウザは定期取得に切り替わる）
  if (process.env.NODE_ENV === "development") return;
  const { env, ctx } = await getCloudflareContext({ async: true });
  try {
    const hub = env.HUB.get(env.HUB.idFromName("global"));
    ctx.waitUntil(hub.notify(userIds, event).catch((error) => console.error("publish failed", error)));
  } catch (error) {
    console.error("publish failed", error);
  }
}

/** グループの作成・招待・退出を、関係するメンバーに知らせる（お知らせメッセージと一覧の更新）。 */
export async function publishGroupChange(change: { roomId: string; message: Message; memberIds: string[] }) {
  await publish(change.memberIds, { type: "message.created", message: change.message });
  await publish(change.memberIds, { type: "room.updated", roomId: change.roomId });
}
