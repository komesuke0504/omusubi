import { signup } from "@/server/invites";
import { getDb, isSameOrigin, jsonError, setSessionCookie } from "@/server/session";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "不正なリクエストです");

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const field = (name: string) => (typeof body?.[name] === "string" ? (body[name] as string) : "");

  const result = await signup(await getDb(), {
    token: field("token"),
    loginId: field("loginId"),
    password: field("password"),
    displayName: field("displayName"),
    emoji: field("emoji"),
  });

  if (!result.ok) {
    switch (result.reason) {
      case "invalid_input":
        return jsonError(400, "invalid_input", result.message);
      case "invite_unusable":
        return jsonError(410, "invite_unusable", "この招待リンクは使えません。管理者に新しいリンクをもらってください");
      case "login_id_taken":
        return jsonError(409, "login_id_taken", "このユーザー ID はすでに使われています");
    }
  }

  await setSessionCookie(result.token, result.expiresAt);
  return Response.json({ user: result.user }, { status: 201 });
}
