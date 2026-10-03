// Next.js（Route Handler / Server Component）から認証を使うための共通処理。

import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSession, type Db, type User } from "./auth";

export const SESSION_COOKIE = "omusubi_session";

export async function getDb(): Promise<Db> {
  const { env } = await getCloudflareContext({ async: true });
  return env.DB;
}

function cookieOptions(expiresAt: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires: new Date(expiresAt),
  };
}

export async function setSessionCookie(token: string, expiresAt: number) {
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** 画面用。ログインしていなければ null。 */
export async function getCurrentUser(): Promise<User | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await getSession(await getDb(), token);
  return session?.user ?? null;
}

/** 画面用。ログインしていなければ /login へ移動する。 */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** 画面用。管理者でなければ / へ移動する。 */
export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}

export function jsonError(status: number, error: string, message: string) {
  return Response.json({ error, message }, { status });
}

/** 変更系 API で、別のサイトから送られたリクエストを拒否する（CSRF 対策）。 */
export function isSameOrigin(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

type ApiContext = { db: Db; user: User };

/**
 * ログインが必要な API の共通処理。
 * Origin の確認、セッションの確認、セッション延長時の Cookie 更新を行う。
 */
export async function withUser(
  request: Request,
  handler: (ctx: ApiContext) => Promise<Response>,
  options: { admin?: boolean } = {},
): Promise<Response> {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "不正なリクエストです");

  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const db = await getDb();
  const session = token ? await getSession(db, token) : null;
  if (!session) return jsonError(401, "unauthorized", "ログインしてください");
  if (options.admin && session.user.role !== "admin") {
    return jsonError(403, "forbidden", "管理者のみ使えます");
  }

  if (session.extended && token) await setSessionCookie(token, session.expiresAt);
  return handler({ db, user: session.user });
}
