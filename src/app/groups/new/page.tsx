import { listFriends } from "@/server/rooms";
import { getDb, requireUser } from "@/server/session";
import NewGroupForm from "./new-group-form";

export default async function NewGroupPage() {
  const user = await requireUser();
  const friends = await listFriends(await getDb(), user.id);
  return <NewGroupForm friends={friends} />;
}
