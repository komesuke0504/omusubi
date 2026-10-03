import { openDirectRoom } from "@/server/rooms";
import { jsonError, withUser } from "@/server/session";

export async function POST(request: Request) {
  return withUser(request, async ({ db, user }) => {
    const body = (await request.json().catch(() => null)) as { userId?: unknown } | null;
    const partnerId = typeof body?.userId === "string" ? body.userId : "";
    const result = await openDirectRoom(db, user.id, partnerId);
    if (!result.ok) return jsonError(400, "invalid_partner", "このユーザーとはトークできません");
    return Response.json({ roomId: result.roomId });
  });
}
