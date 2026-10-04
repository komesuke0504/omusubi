import { publish } from "@/server/realtime";
import { listMessages, sendMessage } from "@/server/rooms";
import { jsonError, withUser } from "@/server/session";

export async function GET(request: Request, ctx: RouteContext<"/api/rooms/[id]/messages">) {
  return withUser(request, async ({ db, user }) => {
    const params = new URL(request.url).searchParams;
    const result = await listMessages(db, (await ctx.params).id, user.id, {
      before: params.get("before") ?? undefined,
      after: params.get("after") ?? undefined,
    });
    if (!result) return jsonError(404, "not_found", "トークが見つかりません");
    return Response.json(result);
  });
}

export async function POST(request: Request, ctx: RouteContext<"/api/rooms/[id]/messages">) {
  return withUser(request, async ({ db, user }) => {
    const body = (await request.json().catch(() => null)) as { body?: unknown } | null;
    const text = typeof body?.body === "string" ? body.body : "";
    const result = await sendMessage(db, (await ctx.params).id, user.id, text);
    if (!result.ok) {
      switch (result.reason) {
        case "not_found":
          return jsonError(404, "not_found", "トークが見つかりません");
        case "read_only":
          return jsonError(403, "read_only", "このトークには送信できません");
        case "invalid_input":
          return jsonError(400, "invalid_input", result.message);
      }
    }
    await publish(result.memberIds, { type: "message.created", message: result.message });
    return Response.json({ message: result.message }, { status: 201 });
  });
}
