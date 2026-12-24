import { Search } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Studio, StudioHeader } from "@/components/studio";
import { AdminNav } from "@/components/admin/admin-nav";
import { AdminUsersList } from "@/components/admin/admin-users-list";
import { HELP_CODE_HOURS } from "@/lib/account/recovery";
import { countAdminUploads, getAdminUsers, planLimitLabels } from "@/lib/admin/data";
import { requireAdminPage } from "@/lib/admin/session";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { MonoDigits } from "@/components/admin/mono-digits";
import { HeaderCount } from "@/components/admin/header-count";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const admin = await requireAdminPage();
  const [{ t, locale }, { total, new7d, rows }, counts] = await Promise.all([getT(), getAdminUsers(q), countAdminUploads()]);

  return (
    <Studio>
      <StudioHeader
        title={t("admin.tabs.users")}
        center={<HeaderCount n={total} label={t(`admin.users.count.${pluralForm(locale, total)}`)} hint={q.trim() ? t("admin.users.found") : <MonoDigits>{t("admin.traffic.in7d", { n: `+${new7d}` })}</MonoDigits>} />}
      />
      <AdminNav failed={counts.failed} />

      <form
        action="/admin/users"
        className="flex gap-2 border-b border-[var(--border)] px-3 py-2 sm:px-5 [&>input]:sm:max-w-md"
        role="search"
      >
        <label htmlFor="admin-user-search" className="sr-only">
          {t("admin.users.searchLabel")}
        </label>
        <Input
          id="admin-user-search"
          name="q"
          defaultValue={q}
          placeholder={t("admin.users.placeholder")}
          autoComplete="off"
          className="max-md:h-11"
        />
        <Button type="submit" variant="secondary" size="icon" aria-label={t("admin.users.search")} className="h-auto shrink-0">
          <Search className="h-4 w-4" aria-hidden />
        </Button>
      </form>

      <AdminUsersList users={rows} selfId={admin.id} planLimits={planLimitLabels()} helpHours={HELP_CODE_HOURS} />
      {total > rows.length && (
        <p className="border-t border-[var(--divider)] px-3 py-3 text-xs text-[var(--text-tertiary)] sm:px-5">{t("admin.users.shown")}</p>
      )}
    </Studio>
  );
}
