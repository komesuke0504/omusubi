"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import FriendPicker from "@/components/friend-picker";
import PageHeader from "@/components/page-header";
import type { Friend } from "@/server/rooms";

export default function NewGroupForm({ friends }: { friends: Friend[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState(new Set<string>());
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const canCreate = name.trim() !== "" && selected.size > 0 && !pending;

  async function create() {
    setPending(true);
    setError("");
    try {
      const res = await fetch("/api/rooms/group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, memberIds: [...selected] }),
      });
      const data = (await res.json().catch(() => null)) as { roomId?: string; message?: string } | null;
      if (!res.ok || !data?.roomId) {
        setError(data?.message ?? "グループを作成できませんでした");
        setPending(false);
        return;
      }
      router.replace(`/rooms/${data.roomId}`);
    } catch {
      setError("通信に失敗しました。電波の良いところでもう一度お試しください");
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col">
      <PageHeader
        title="グループ作成"
        backHref="/"
        action={
          <button onClick={create} disabled={!canCreate} className="px-1 font-bold text-brand-dark disabled:text-gray-300">
            作成
          </button>
        }
      />
      <div className="border-b border-gray-100 p-4">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="グループ名（例: 家族）"
          maxLength={30}
          className="w-full rounded-lg border border-gray-300 px-4 py-3 outline-none focus:border-brand"
        />
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </div>
      <p className="px-4 pt-4 pb-1 text-xs text-gray-500">メンバーを選択（{selected.size} 人選択中）</p>
      <FriendPicker friends={friends} selected={selected} onChange={setSelected} />
    </main>
  );
}
