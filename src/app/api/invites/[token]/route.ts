import { isInviteUsable } from "@/server/invites";
import { getDb } from "@/server/session";

export async function GET(_request: Request, ctx: RouteContext<"/api/invites/[token]">) {
  const { token } = await ctx.params;
  return Response.json({ usable: await isInviteUsable(await getDb(), token) });
}
