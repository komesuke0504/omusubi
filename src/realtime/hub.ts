// リアルタイム配信の Durable Object。アプリ全体で 1 つだけ使う。
// Worker の入口（/worker.ts）からだけ読み込む。Next.js のコードからは import しないこと
// （cloudflare:workers は Workers の実行環境にしかない）。

import { DurableObject } from "cloudflare:workers";
import { PING, PONG, type ServerEvent } from "./events";

export const USER_HEADER = "X-Omusubi-User";

export class Hub extends DurableObject<CloudflareEnv> {
  constructor(ctx: DurableObjectState, env: CloudflareEnv) {
    super(ctx, env);
    // ping への応答は Hub を起こさずに返す（Hibernation 中も課金されない）
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  /** WebSocket 接続を受け付ける。認証は Worker の入口で済ませ、ユーザー ID をヘッダーで受け取る。 */
  async fetch(request: Request): Promise<Response> {
    const userId = request.headers.get(USER_HEADER);
    if (!userId || request.headers.get("Upgrade") !== "websocket") {
      return new Response("Expected WebSocket", { status: 400 });
    }
    const { 0: client, 1: server } = new WebSocketPair();
    // ユーザー ID をタグにしておき、配信時にそのユーザーの接続だけを取り出す
    this.ctx.acceptWebSocket(server, [userId]);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 指定したユーザーが開いているすべての接続にイベントを送る。 */
  async notify(userIds: string[], event: ServerEvent): Promise<void> {
    const data = JSON.stringify(event);
    for (const userId of new Set(userIds)) {
      for (const ws of this.ctx.getWebSockets(userId)) {
        try {
          ws.send(data);
        } catch {
          // すでに切れている接続は無視する
        }
      }
    }
  }

  /** アカウントの停止・削除時に、そのユーザーの接続をすべて切る。 */
  async disconnect(userId: string): Promise<void> {
    await this.notify([userId], { type: "session.revoked" });
    for (const ws of this.ctx.getWebSockets(userId)) ws.close(4001, "session revoked");
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    ws.close(code, reason);
  }
}
