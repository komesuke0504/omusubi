import { createInvite, listInvites } from "@/server/invites";
import { withUser } from "@/server/session";

export async function GET(request: Request) {
  return withUser(request, async ({ db }) => Response.json({ invites: await listInvites(db) }), { admin: true });
}

export async function POST(request: Request) {
  return withUser(
    request,
    async ({ db, user }) => {
      const body = (await request.json().catch(() => null)) as { memo?: unknown } | null;
      const memo = typeof body?.memo === "string" ? body.memo.slice(0, 50) : null;
      const invite = await createInvite(db, user.id, memo);
      // 招待 URL を返すのはこのときだけ（DB にはトークンのハッシュしか残らない）
      const url = new URL(`/signup?token=${invite.token}`, request.url).toString();
      return Response.json({ id: invite.id, url, expiresAt: invite.expiresAt }, { status: 201 });
    },
    { admin: true },
  );
}
