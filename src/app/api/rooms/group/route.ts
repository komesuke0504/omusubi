import { deliverGroupChange } from "@/server/realtime";
import { createGroup } from "@/server/rooms";
import { jsonError, withUser } from "@/server/session";

export async function POST(request: Request) {
  return withUser(request, async ({ db, user }) => {
    const body = (await request.json().catch(() => null)) as { name?: unknown; memberIds?: unknown } | null;
    const name = typeof body?.name === "string" ? body.name : "";
    const memberIds = Array.isArray(body?.memberIds) ? body.memberIds.filter((id) => typeof id === "string") : [];

    const result = await createGroup(db, user.id, name, memberIds);
    if (!result.ok) {
      return result.reason === "invalid_input"
        ? jsonError(400, "invalid_input", result.message)
        : jsonError(404, "not_found", "グループを作成できませんでした");
    }
    await deliverGroupChange(result, { push: true });
    return Response.json({ roomId: result.roomId }, { status: 201 });
  });
}
