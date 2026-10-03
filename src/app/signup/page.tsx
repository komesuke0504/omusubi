import Link from "next/link";
import { redirect } from "next/navigation";
import { isInviteUsable } from "@/server/invites";
import { getCurrentUser, getDb } from "@/server/session";
import SignupForm from "./signup-form";

export default async function SignupPage(props: PageProps<"/signup">) {
  if (await getCurrentUser()) redirect("/");

  const { token } = await props.searchParams;
  const usable = typeof token === "string" && (await isInviteUsable(await getDb(), token));

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-10">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" width={64} height={64} className="rounded-2xl" />
      <h1 className="mt-3 text-xl font-bold">お結びに参加する</h1>
      {usable ? (
        <SignupForm token={token} />
      ) : (
        <div className="mt-8 max-w-xs text-center text-sm text-gray-600">
          <p>この招待リンクは使えません。</p>
          <p className="mt-1">すでに使われたか、期限が切れている可能性があります。管理者に新しいリンクをもらってください。</p>
          <Link href="/login" className="mt-6 inline-block text-brand-dark underline">
            ログイン画面へ
          </Link>
        </div>
      )}
    </main>
  );
}
