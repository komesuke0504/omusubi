import { withUser } from "@/server/session";

export async function GET(request: Request) {
  return withUser(request, async ({ user }) => Response.json({ user }));
}
