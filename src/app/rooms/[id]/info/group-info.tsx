"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Avatar from "@/components/avatar";
import FriendPicker from "@/components/friend-picker";
import PageHeader from "@/components/page-header";
import type { Friend, RoomDetail } from "@/server/rooms";

type Props = { room: RoomDetail; me: string; invitable: Friend[] };

export default function GroupInfo({ room, me, invitable }: Props) {
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  const [selected, setSelected] = useState(new Set<string>());
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function invite() {
    setPending(true);
    setError("");
    try {
      const res = await fetch(`/api/rooms/${room.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userIds: [...selected] }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { message?: string } | null;
        setError(data?.message ?? "招待できませんでした");
        return;
      }
      setInviting(false);
      setSelected(new Set());
      router.refresh();
    } catch {
      setError("通信に失敗しました。電波の良いところでもう一度お試しください");
    } finally {
      setPending(false);
    }
  }

  async function leave() {
    if (!confirm(`「${room.name}」から退出しますか？\n退出すると、このグループのトークは見られなくなります。`)) return;
    setPending(true);
    const res = await fetch(`/api/rooms/${room.id}/members/me`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setError("退出できませんでした");
      setPending(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  if (inviting) {
    return (
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col">
        <PageHeader
          title="メンバーを招待"
          action={
            <div className="flex gap-3">
              <button onClick={() => setInviting(false)} className="px-1 text-gray-500">
                やめる
              </button>
              <button
                onClick={invite}
                disabled={selected.size === 0 || pending}
                className="px-1 font-bold text-brand-dark disabled:text-gray-300"
              >
                招待
              </button>
            </div>
          }
        />
        {error && <p className="px-4 pt-3 text-sm text-red-600">{error}</p>}
        <p className="px-4 pt-4 pb-1 text-xs text-gray-500">招待する友だちを選択（{selected.size} 人選択中）</p>
        <FriendPicker friends={invitable} selected={selected} onChange={setSelected} />
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col">
      <PageHeader title="グループ情報" backHref={`/rooms/${room.id}`} />
      <div className="flex flex-col items-center gap-2 px-4 py-6">
        <Avatar emoji={room.emoji} size={72} />
        <p className="text-lg font-bold">{room.name}</p>
      </div>
      {error && <p className="px-4 pb-2 text-sm text-red-600">{error}</p>}

      <p className="px-4 pt-2 pb-1 text-xs text-gray-500">メンバー {room.members.length}</p>
      <ul>
        <li>
          <button
            onClick={() => setInviting(true)}
            disabled={invitable.length === 0}
            className="flex w-full items-center gap-3 px-4 py-2 text-left text-brand-dark active:bg-gray-50 disabled:text-gray-300"
          >
            <span className="flex size-11 items-center justify-center rounded-full border-2 border-dashed border-current text-xl">
              ＋
            </span>
            {invitable.length === 0 ? "招待できる友だちがいません" : "メンバーを招待"}
          </button>
        </li>
        {room.members.map((member) => (
          <li key={member.id} className="flex items-center gap-3 px-4 py-2">
            <Avatar emoji={member.emoji} />
            <span className="min-w-0 flex-1 truncate">
              {member.displayName}
              {member.id === me && <span className="ml-1 text-xs text-gray-400">（自分）</span>}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-6 border-t border-gray-100 px-4 py-6">
        <button
          onClick={leave}
          disabled={pending}
          className="w-full rounded-lg border border-red-200 py-3 text-red-600 active:bg-red-50 disabled:opacity-60"
        >
          グループを退出
        </button>
      </div>
    </main>
  );
}
