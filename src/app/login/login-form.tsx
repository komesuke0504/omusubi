"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loginId: form.get("loginId"), password: form.get("password") }),
      });
      if (res.ok) {
        router.replace("/");
        router.refresh();
        return;
      }
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(data?.message ?? "ログインできませんでした");
    } catch {
      setError("通信に失敗しました。電波の良いところでもう一度お試しください");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-8 flex w-full max-w-xs flex-col gap-3">
      <input
        name="loginId"
        placeholder="ユーザー ID"
        autoComplete="username"
        autoCapitalize="none"
        required
        className="rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-brand"
      />
      <input
        name="password"
        type="password"
        placeholder="パスワード"
        autoComplete="current-password"
        required
        className="rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-brand"
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="mt-2 rounded-lg bg-brand py-3 font-bold text-white active:bg-brand-dark disabled:opacity-60"
      >
        {pending ? "ログイン中…" : "ログイン"}
      </button>
    </form>
  );
}
