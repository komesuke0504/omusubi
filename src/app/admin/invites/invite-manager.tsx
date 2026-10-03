"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Invite, InviteStatus } from "@/server/invites";

const STATUS_LABEL: Record<InviteStatus, string> = {
  active: "未使用",
  used: "使用済み",
  revoked: "無効化",
  expired: "期限切れ",
};

const dateFormat = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export default function InviteManager({ invites }: { invites: Invite[] }) {
  const router = useRouter();
  const [memo, setMemo] = useState("");
  const [issued, setIssued] = useState<{ url: string; memo: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function issue(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/admin/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memo }),
      });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { url: string };
      setIssued({ url: data.url, memo });
      setCopied(false);
      setMemo("");
      router.refresh();
    } catch {
      setError("招待リンクを発行できませんでした");
    } finally {
      setPending(false);
    }
  }

  async function copy(url: string) {
    await navigator.clipboard.writeText(url);
    setCopied(true);
  }

  async function revoke(invite: Invite) {
    if (!confirm(`「${invite.memo ?? "メモなし"}」の招待リンクを無効化しますか？`)) return;
    const res = await fetch(`/api/admin/invites/${invite.id}`, { method: "DELETE" });
    if (!res.ok) setError("無効化できませんでした");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6 p-4">
      <form onSubmit={issue} className="flex flex-col gap-2">
        <label className="text-sm font-bold" htmlFor="memo">
          新しい招待リンクを発行
        </label>
        <div className="flex gap-2">
          <input
            id="memo"
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="誰に渡すか（例: 母）"
            maxLength={50}
            className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 outline-none focus:border-brand"
          />
          <button
            type="submit"
            disabled={pending}
            className="shrink-0 rounded-lg bg-brand px-4 py-2 font-bold text-white active:bg-brand-dark disabled:opacity-60"
          >
            発行
          </button>
        </div>
        <p className="text-xs text-gray-500">リンクは 1 回だけ使えて、7 日で期限が切れます。</p>
      </form>

      {issued && (
        <div className="rounded-lg border border-brand bg-brand/5 p-3">
          <p className="text-sm font-bold">{issued.memo ? `「${issued.memo}」用の` : ""}招待リンクを発行しました</p>
          <p className="mt-2 break-all rounded bg-white p-2 font-mono text-xs">{issued.url}</p>
          <button
            onClick={() => copy(issued.url)}
            className="mt-2 w-full rounded-lg bg-brand py-2 text-sm font-bold text-white active:bg-brand-dark"
          >
            {copied ? "コピーしました" : "リンクをコピー"}
          </button>
          <p className="mt-2 text-xs text-gray-600">
            このリンクはこの画面でしか表示されません。コピーして本人に渡してください。
          </p>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <section>
        <h2 className="mb-2 text-sm font-bold">発行済みのリンク</h2>
        {invites.length === 0 ? (
          <p className="text-sm text-gray-500">まだありません</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {invites.map((invite) => (
              <li key={invite.id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate">{invite.memo ?? <span className="text-gray-400">メモなし</span>}</p>
                  <p className="text-xs text-gray-500">
                    {invite.usedBy
                      ? `${invite.usedBy.emoji} ${invite.usedBy.displayName} さんが登録`
                      : `期限 ${dateFormat.format(invite.expiresAt)}`}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                    invite.status === "active" ? "bg-brand/15 text-brand-dark" : "bg-gray-100 text-gray-500"
                  }`}
                >
                  {STATUS_LABEL[invite.status]}
                </span>
                {invite.status === "active" && (
                  <button onClick={() => revoke(invite)} className="shrink-0 text-xs text-red-600">
                    無効化
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
