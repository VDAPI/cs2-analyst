import { Search } from "lucide-react";
import { Button, Input, PageHeader } from "@/components/ui";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminUsersList } from "@/components/admin/admin-users-list";
import { countAdminUploads, getAdminUsers, planLimitLabels } from "@/lib/admin/data";
import { requireAdminPage } from "@/lib/admin/session";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const admin = await requireAdminPage();
  const [users, counts] = await Promise.all([getAdminUsers(q), countAdminUploads()]);

  return (
    <div className="space-y-6">
      <PageHeader title="Konta" />
      <AdminNav failed={counts.failed} />

      <form action="/admin/users" className="flex gap-2 sm:max-w-md" role="search">
        <label htmlFor="admin-user-search" className="sr-only">
          Szukaj konta
        </label>
        <Input
          id="admin-user-search"
          name="q"
          defaultValue={q}
          placeholder="E-mail, nick FACEIT, Steam ID"
          autoComplete="off"
        />
        <Button type="submit" variant="secondary" size="icon" aria-label="Szukaj" className="h-auto shrink-0">
          <Search className="h-4 w-4" aria-hidden />
        </Button>
      </form>

      <AdminUsersList users={users} selfId={admin.id} planLimits={planLimitLabels()} />
    </div>
  );
}
