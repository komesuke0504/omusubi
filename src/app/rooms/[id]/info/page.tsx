import { notFound } from "next/navigation";
import LiveRefresh from "@/components/live-refresh";
import { getRoom, listFriends } from "@/server/rooms";
import { getDb, requireUser } from "@/server/session";
import GroupInfo from "./group-info";

export default async function GroupInfoPage(props: PageProps<"/rooms/[id]/info">) {
  const user = await requireUser();
  const { id } = await props.params;
  const db = await getDb();

  const [room, friends] = await Promise.all([getRoom(db, id, user.id), listFriends(db, user.id)]);
  if (!room || room.type !== "group") notFound();

  const memberIds = new Set(room.members.map((m) => m.id));
  return (
    <>
      <LiveRefresh fallbackIntervalMs={10_000} />
      <GroupInfo room={room} me={user.id} invitable={friends.filter((f) => !memberIds.has(f.id))} />
    </>
  );
}
