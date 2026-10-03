import { getRoom } from "@/server/rooms";
import { jsonError, withUser } from "@/server/session";

export async function GET(request: Request, ctx: RouteContext<"/api/rooms/[id]">) {
  return withUser(request, async ({ db, user }) => {
    const room = await getRoom(db, (await ctx.params).id, user.id);
    if (!room) return jsonError(404, "not_found", "トークが見つかりません");
    return Response.json({ room });
  });
}
