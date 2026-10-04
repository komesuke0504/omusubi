import { deleteSubscription, saveSubscription } from "@/server/push";
import { jsonError, withUser } from "@/server/session";

type Body = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };

function isHttpsUrl(value: unknown): value is string {
  try {
    return typeof value === "string" && new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/** この端末で通知を受け取る（ブラウザの PushSubscription をそのまま送る）。 */
export async function POST(request: Request) {
  return withUser(request, async ({ db, user }) => {
    const body = (await request.json().catch(() => null)) as Body | null;
    const { endpoint, keys } = body ?? {};
    if (!isHttpsUrl(endpoint) || typeof keys?.p256dh !== "string" || typeof keys?.auth !== "string") {
      return jsonError(400, "invalid_input", "通知の登録に失敗しました");
    }
    await saveSubscription(db, user.id, { endpoint, p256dh: keys.p256dh, auth: keys.auth });
    return new Response(null, { status: 204 });
  });
}

/** この端末で通知を受け取るのをやめる。 */
export async function DELETE(request: Request) {
  return withUser(request, async ({ db, user }) => {
    const body = (await request.json().catch(() => null)) as Body | null;
    if (typeof body?.endpoint === "string") await deleteSubscription(db, user.id, body.endpoint);
    return new Response(null, { status: 204 });
  });
}
