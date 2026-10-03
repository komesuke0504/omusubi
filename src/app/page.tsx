import { requireUser } from "@/server/session";
import LogoutButton from "./logout-button";

// トーク一覧は後のステップで作る。今はログイン確認用の仮画面。
export default async function Home() {
  const user = await requireUser();

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6">
      <p className="text-5xl">{user.emoji}</p>
      <p className="text-lg">
        <span className="font-bold">{user.displayName}</span> さん、こんにちは
      </p>
      {user.role === "admin" && <p className="text-sm text-gray-500">管理者としてログイン中</p>}
      <LogoutButton />
    </main>
  );
}
