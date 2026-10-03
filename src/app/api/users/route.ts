import { listFriends } from "@/server/rooms";
import { withUser } from "@/server/session";

export async function GET(request: Request) {
  return withUser(request, async ({ db, user }) => Response.json({ users: await listFriends(db, user.id) }));
}
