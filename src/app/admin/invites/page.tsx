import PageHeader from "@/components/page-header";
import { listInvites } from "@/server/invites";
import { getDb, requireAdmin } from "@/server/session";
import InviteManager from "./invite-manager";

export default async function AdminInvitesPage() {
  await requireAdmin();
  const invites = await listInvites(await getDb());

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col">
      <PageHeader title="招待リンク" backHref="/settings" />
      <InviteManager invites={invites} />
    </main>
  );
}
