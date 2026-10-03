import { revokeInvite } from "@/server/invites";
import { jsonError, withUser } from "@/server/session";

export async function DELETE(request: Request, ctx: RouteContext<"/api/admin/invites/[id]">) {
  return withUser(
    request,
    async ({ db }) => {
      const { id } = await ctx.params;
      if (!(await revokeInvite(db, id))) {
        return jsonError(409, "not_revocable", "使用済み・無効化済みのリンクは無効化できません");
      }
      return new Response(null, { status: 204 });
    },
    { admin: true },
  );
}
