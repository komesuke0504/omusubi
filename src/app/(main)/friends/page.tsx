import Avatar from "@/components/avatar";
import PageHeader from "@/components/page-header";
import { listFriends } from "@/server/rooms";
import { getDb, requireUser } from "@/server/session";
import FriendButton from "./friend-button";

export default async function FriendsPage() {
  const user = await requireUser();
  const friends = await listFriends(await getDb(), user.id);

  return (
    <>
      <PageHeader title="友だち" />
      <div className="flex items-center gap-3 border-b border-gray-100 px-4 py-3">
        <Avatar emoji={user.emoji} size={56} />
        <p className="font-bold">{user.displayName}</p>
      </div>
      <p className="px-4 pt-4 pb-1 text-xs text-gray-500">友だち {friends.length}</p>
      {friends.length === 0 ? (
        <p className="px-4 py-6 text-sm text-gray-500">まだ友だちがいません。管理者に招待してもらいましょう。</p>
      ) : (
        <ul>
          {friends.map((friend) => (
            <li key={friend.id}>
              <FriendButton friend={friend} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
