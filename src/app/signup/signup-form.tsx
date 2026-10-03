"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import EmojiPicker from "@/components/emoji-picker";

const inputClass = "w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-brand";

export default function SignupForm({ token }: { token: string }) {
  const router = useRouter();
  const [emoji, setEmoji] = useState("🍙");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get("password") !== form.get("passwordConfirm")) {
      setError("パスワードが一致しません");
      return;
    }
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          loginId: form.get("loginId"),
          password: form.get("password"),
          displayName: form.get("displayName"),
          emoji,
        }),
      });
      if (res.ok) {
        router.replace("/");
        router.refresh();
        return;
      }
      const data = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(data?.message ?? "登録できませんでした");
    } catch {
      setError("通信に失敗しました。電波の良いところでもう一度お試しください");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 flex w-full max-w-sm flex-col gap-5">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">表示名</span>
        <input name="displayName" placeholder="例: はなこ" maxLength={20} required className={inputClass} />
        <span className="text-xs text-gray-500">トークで相手に表示される名前です</span>
      </label>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-bold">アイコン</span>
        <EmojiPicker value={emoji} onChange={setEmoji} />
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">ユーザー ID</span>
        <input
          name="loginId"
          placeholder="例: hanako"
          autoComplete="username"
          autoCapitalize="none"
          pattern="[a-z0-9_\-]{3,20}"
          required
          className={inputClass}
        />
        <span className="text-xs text-gray-500">ログインに使います。小文字の英数字と _ - で 3〜20 文字</span>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">パスワード</span>
        <input name="password" type="password" autoComplete="new-password" minLength={8} required className={inputClass} />
        <span className="text-xs text-gray-500">8 文字以上</span>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-bold">パスワード（確認）</span>
        <input name="passwordConfirm" type="password" autoComplete="new-password" required className={inputClass} />
      </label>

      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-brand py-3 font-bold text-white active:bg-brand-dark disabled:opacity-60"
      >
        {pending ? "登録中…" : "登録してはじめる"}
      </button>
    </form>
  );
}
