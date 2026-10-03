import { listRooms } from "@/server/rooms";
import { withUser } from "@/server/session";

export async function GET(request: Request) {
  return withUser(request, async ({ db, user }) => Response.json({ rooms: await listRooms(db, user.id) }));
}
