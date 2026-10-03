import { cookies } from "next/headers";
import { deleteSession } from "@/server/auth";
import { SESSION_COOKIE, clearSessionCookie, getDb, isSameOrigin, jsonError } from "@/server/session";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "不正なリクエストです");

  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(await getDb(), token);
  await clearSessionCookie();
  return new Response(null, { status: 204 });
}
