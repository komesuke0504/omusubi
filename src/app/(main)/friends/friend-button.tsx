"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import Avatar from "@/components/avatar";
import type { Friend } from "@/server/rooms";

/** タップすると、その友だちとの 1対1 トークを開く。 */
export default function FriendButton({ friend }: { friend: Friend }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function open() {
    setPending(true);
    try {
      const res = await fetch("/api/rooms/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: friend.id }),
      });
      if (!res.ok) throw new Error();
      const { roomId } = (await res.json()) as { roomId: string };
      router.push(`/rooms/${roomId}`);
    } catch {
      alert("トークを開けませんでした");
      setPending(false);
    }
  }

  return (
    <button
      onClick={open}
      disabled={pending}
      className="flex w-full items-center gap-3 px-4 py-2 text-left active:bg-gray-50 disabled:opacity-60"
    >
      <Avatar emoji={friend.emoji} />
      <span className="min-w-0 flex-1 truncate">{friend.displayName}</span>
    </button>
  );
}
