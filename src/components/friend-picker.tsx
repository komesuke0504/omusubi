"use client";

import Avatar from "@/components/avatar";
import type { Friend } from "@/server/rooms";

type Props = {
  friends: Friend[];
  selected: Set<string>;
  onChange: (selected: Set<string>) => void;
};

/** 友だちを複数選ぶ（グループの作成・招待で使う）。 */
export default function FriendPicker({ friends, selected, onChange }: Props) {
  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  }

  if (friends.length === 0) {
    return <p className="px-4 py-6 text-sm text-gray-500">選べる友だちがいません</p>;
  }

  return (
    <ul>
      {friends.map((friend) => {
        const checked = selected.has(friend.id);
        return (
          <li key={friend.id}>
            <label className="flex cursor-pointer items-center gap-3 px-4 py-2 active:bg-gray-50">
              <Avatar emoji={friend.emoji} />
              <span className="min-w-0 flex-1 truncate">{friend.displayName}</span>
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(friend.id)}
                className="size-5 accent-brand"
              />
            </label>
          </li>
        );
      })}
    </ul>
  );
}
