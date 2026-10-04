"use client";

import { useRouter } from "next/navigation";
import { unsubscribePush } from "@/lib/push-client";

export default function LogoutButton() {
  const router = useRouter();

  async function logout() {
    // ログアウトした端末に通知が届き続けないよう、先に購読をやめる
    await unsubscribePush().catch(() => {});
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  return (
    <button onClick={logout} className="rounded-lg border border-gray-300 px-6 py-2 text-sm text-gray-700">
      ログアウト
    </button>
  );
}
