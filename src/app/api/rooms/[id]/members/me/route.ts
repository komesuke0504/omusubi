import { deliverGroupChange } from "@/server/realtime";
import { leaveGroup } from "@/server/rooms";
import { jsonError, withUser } from "@/server/session";

/** グループから退出する。 */
export async function DELETE(request: Request, ctx: RouteContext<"/api/rooms/[id]/members/me">) {
  return withUser(request, async ({ db, user }) => {
    const result = await leaveGroup(db, (await ctx.params).id, user.id);
    if (!result.ok) return jsonError(404, "not_found", "グループが見つかりません");
    await deliverGroupChange(result, { push: false });
    return new Response(null, { status: 204 });
  });
}
