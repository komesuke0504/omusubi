import { notFound } from "next/navigation";
import { getRoom, listMessages } from "@/server/rooms";
import { getDb, requireUser } from "@/server/session";
import ChatRoom from "./chat-room";

export default async function RoomPage(props: PageProps<"/rooms/[id]">) {
  const user = await requireUser();
  const { id } = await props.params;
  const db = await getDb();

  const [room, initial] = await Promise.all([getRoom(db, id, user.id), listMessages(db, id, user.id)]);
  if (!room || !initial) notFound();

  return <ChatRoom room={room} me={user.id} initialMessages={initial.messages} initialHasMore={initial.hasMore} />;
}
