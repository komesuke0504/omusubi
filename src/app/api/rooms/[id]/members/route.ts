import { deliverGroupChange } from "@/server/realtime";
import { inviteToGroup } from "@/server/rooms";
import { jsonError, withUser } from "@/server/session";

/** グループにメンバーを招待する。 */
export async function POST(request: Request, ctx: RouteContext<"/api/rooms/[id]/members">) {
  return withUser(request, async ({ db, user }) => {
    const body = (await request.json().catch(() => null)) as { userIds?: unknown } | null;
    const userIds = Array.isArray(body?.userIds) ? body.userIds.filter((id) => typeof id === "string") : [];

    const result = await inviteToGroup(db, (await ctx.params).id, user.id, userIds);
    if (!result.ok) {
      return result.reason === "invalid_input"
        ? jsonError(400, "invalid_input", result.message)
        : jsonError(404, "not_found", "グループが見つかりません");
    }
    await deliverGroupChange(result, { push: true });
    return new Response(null, { status: 204 });
  });
}
