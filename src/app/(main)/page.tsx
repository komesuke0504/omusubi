import Link from "next/link";
import LiveRefresh from "@/components/live-refresh";
import Avatar from "@/components/avatar";
import PageHeader from "@/components/page-header";
import { formatListTime } from "@/lib/format";
import { listRooms } from "@/server/rooms";
import { getDb, requireUser } from "@/server/session";

export default async function TalkListPage() {
  const user = await requireUser();
  const rooms = await listRooms(await getDb(), user.id);

  return (
    <>
      <PageHeader
        title="トーク"
        action={
          <Link href="/groups/new" className="rounded-full px-2 py-1 text-sm font-bold text-brand-dark active:bg-gray-100">
            ＋ グループ作成
          </Link>
        }
      />
      <LiveRefresh fallbackIntervalMs={10_000} />
      {rooms.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-sm text-gray-500">
          <p>まだトークはありません</p>
          <Link href="/friends" className="rounded-full bg-brand px-5 py-2 font-bold text-white">
            友だちとトークをはじめる
          </Link>
        </div>
      ) : (
        <ul>
          {rooms.map((room) => (
            <li key={room.id}>
              <Link href={`/rooms/${room.id}`} className="flex items-center gap-3 px-4 py-2.5 active:bg-gray-50">
                <Avatar emoji={room.emoji} size={52} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <p className="min-w-0 flex-1 truncate font-bold">
                      {room.name}
                      {room.type === "group" && (
                        <span className="ml-1 font-normal text-gray-400">({room.memberCount})</span>
                      )}
                    </p>
                    <time className="shrink-0 text-xs text-gray-400">{formatListTime(room.updatedAt)}</time>
                  </div>
                  <p className="truncate text-sm text-gray-500">{room.lastMessage?.body ?? ""}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
