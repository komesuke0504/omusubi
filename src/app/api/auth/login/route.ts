import { login } from "@/server/auth";
import { getDb, isSameOrigin, jsonError, setSessionCookie } from "@/server/session";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "不正なリクエストです");

  const body = (await request.json().catch(() => null)) as { loginId?: unknown; password?: unknown } | null;
  const loginId = typeof body?.loginId === "string" ? body.loginId : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!loginId || !password) {
    return jsonError(400, "invalid_input", "ユーザー ID とパスワードを入力してください");
  }

  const result = await login(await getDb(), loginId, password);
  if (!result.ok) {
    return result.reason === "locked"
      ? jsonError(429, "locked", "ログインに続けて失敗したため、15 分間ログインできません")
      : jsonError(401, "invalid_credentials", "ユーザー ID またはパスワードが違います");
  }

  await setSessionCookie(result.token, result.expiresAt);
  return Response.json({ user: result.user });
}
