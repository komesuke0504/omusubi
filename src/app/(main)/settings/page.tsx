import Link from "next/link";
import Avatar from "@/components/avatar";
import PageHeader from "@/components/page-header";
import { requireUser } from "@/server/session";
import LogoutButton from "./logout-button";

// プロフィールとパスワードの変更は後のステップで追加する。
export default async function SettingsPage() {
  const user = await requireUser();

  return (
    <>
      <PageHeader title="設定" />
      <div className="flex flex-col items-center gap-2 px-4 py-8">
        <Avatar emoji={user.emoji} size={80} />
        <p className="text-lg font-bold">{user.displayName}</p>
        <p className="text-sm text-gray-500">ID: {user.loginId}</p>
      </div>
      {user.role === "admin" && (
        <ul className="border-y border-gray-100">
          <li>
            <Link href="/admin/invites" className="flex items-center justify-between px-4 py-3 active:bg-gray-50">
              招待リンクの管理
              <span className="text-gray-400">›</span>
            </Link>
          </li>
        </ul>
      )}
      <div className="flex justify-center py-8">
        <LogoutButton />
      </div>
    </>
  );
}
