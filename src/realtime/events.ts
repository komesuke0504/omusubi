// サーバーからブラウザへ WebSocket で送るイベント（docs/design.md の「6. リアルタイム配信」）。
// ブラウザ側からも読むので、サーバー専用のコードは import しない。

import type { Message } from "@/server/rooms";

export type ServerEvent =
  | { type: "message.created"; message: Message }
  | { type: "room.updated"; roomId: string }
  | { type: "session.revoked" };

/** ブラウザから Hub へ送るメッセージ。今どのトークを画面に表示しているか（通知を送らない判定に使う）。 */
export type ClientMessage = { type: "view"; roomId: string | null };

/** 接続を保つために、ブラウザはこの文字列を定期的に送り、Hub は "pong" を返す。 */
export const PING = "ping";
export const PONG = "pong";
