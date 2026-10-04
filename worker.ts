// Cloudflare Worker の入口。
// OpenNext が生成した Next.js の Worker を包み、WebSocket の接続（/api/ws）だけを先に処理する。
// Next.js の Route Handler では WebSocket を受け付けられないため。

// `opennextjs-cloudflare build` で生成される。ビルド前は存在しないので型チェックを外す。
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import nextWorker from "./.open-next/worker.js";
import { getSession, SESSION_COOKIE } from "./src/server/auth";
import { Hub, USER_HEADER } from "./src/realtime/hub";

export { Hub };

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

async function handleWebSocket(request: Request, env: CloudflareEnv): Promise<Response> {
  if (request.headers.get("Upgrade") !== "websocket") {
    return new Response("Expected WebSocket", { status: 426 });
  }
  // 別のサイトのページから接続されないようにする
  if (request.headers.get("Origin") !== new URL(request.url).origin) {
    return new Response("Forbidden", { status: 403 });
  }
  const token = readCookie(request, SESSION_COOKIE);
  const session = token ? await getSession(env.DB, token) : null;
  if (!session) return new Response("Unauthorized", { status: 401 });

  const headers = new Headers(request.headers);
  headers.set(USER_HEADER, session.user.id);
  const hub = env.HUB.get(env.HUB.idFromName("global"));
  return hub.fetch(new Request(request.url, { headers }));
}

export default {
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname === "/api/ws") {
      return handleWebSocket(request, env);
    }
    return nextWorker.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<CloudflareEnv>;
