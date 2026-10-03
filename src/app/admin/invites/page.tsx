import Link from "next/link";
import { listInvites } from "@/server/invites";
import { getDb, requireAdmin } from "@/server/session";
import InviteManager from "./invite-manager";

export default async function AdminInvitesPage() {
  await requireAdmin();
  const invites = await listInvites(await getDb());

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
        <Link href="/" className="text-2xl leading-none text-gray-500" aria-label="戻る">
          ‹
        </Link>
        <h1 className="font-bold">招待リンク</h1>
      </header>
      <InviteManager invites={invites} />
    </main>
  );
}
