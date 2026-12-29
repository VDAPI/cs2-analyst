"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, ShieldCheck, Users } from "lucide-react";
import { Badge, Button, buttonVariants, Checkbox, EmptyState, Input, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/format";
import { HelpCode } from "./help-code";
import { MonoDigits } from "./mono-digits";
import { formatDate } from "@/lib/utils/formatters";
import type { AdminUserRow } from "@/lib/admin/data";
import type { Plan } from "@prisma/client";

const PLANS: Plan[] = ["FREE", "PRO", "TEAM"];
/** The colours of the subscriptions panel. */
const PLAN_BADGE = { FREE: "neutral", PRO: "default", TEAM: "lime" } as const satisfies Record<Plan, string>;
const PLAN_NAME: Record<Plan, MessageKey> = { FREE: "admin.users.free", PRO: "admin.subs.pro", TEAM: "admin.subs.team" };

function UserEditor({
  user,
  isSelf,
  planLimits,
  onDone,
}: {
  user: AdminUserRow;
  isSelf: boolean;
  planLimits: Record<Plan, string>;
  onDone: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [plan, setPlan] = useState<Plan>(user.plan);
  const [limit, setLimit] = useState(user.monthlyDemoLimit == null ? "" : String(user.monthlyDemoLimit));
  const [admin, setAdmin] = useState(user.role === "ADMIN");
  const [saving, setSaving] = useState(false);

  /** Admin reads every account, so handing it out takes a second press. */
  const [confirming, setConfirming] = useState(false);

  const trimmed = limit.trim();
  const parsedLimit = trimmed === "" ? null : Number(trimmed);
  // Only what changed here, so an old view can't undo another admin's edit.
  const changes = {
    ...(plan !== user.plan && { plan }),
    ...(parsedLimit !== user.monthlyDemoLimit && { monthlyDemoLimit: parsedLimit }),
    ...(admin !== (user.role === "ADMIN") && { role: admin ? "ADMIN" : "USER" }),
  };

  async function save() {
    if (parsedLimit !== null && (!Number.isInteger(parsedLimit) || parsedLimit < 0)) {
      toast({ title: t("admin.users.badLimit"), variant: "warning" });
      return;
    }
    if (changes.role === "ADMIN" && !confirming) {
      setConfirming(true);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      }).catch(() => null);
      if (!res?.ok) {
        toast({ title: t(res?.status === 409 ? "admin.users.planStripe" : "admin.users.saveFailed"), variant: "error" });
        return;
      }
      toast({ title: t("admin.users.saved"), variant: "success" });
      onDone();
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="mt-3 grid gap-3 border-t border-[var(--divider)] pt-3 sm:grid-cols-[14rem_12rem_auto] sm:items-end"
    >
      <label className="flex flex-col gap-1 text-xs text-[var(--text-tertiary)]">
        {t(user.planFromStripe ? "admin.users.planStripe" : "admin.users.plan")}
        <select
          value={plan}
          onChange={(e) => setPlan(e.target.value as Plan)}
          disabled={user.planFromStripe}
          className="h-11 rounded-md border border-[var(--border-hover)] bg-[var(--surface-2)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none disabled:opacity-50 md:h-9"
        >
          {PLANS.map((p) => (
            <option key={p} value={p}>
              {t("admin.users.planOption", { plan: t(PLAN_NAME[p]), limit: planLimits[p] })}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-xs text-[var(--text-tertiary)]">
        {t("admin.users.limit")}
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          value={limit}
          onChange={(e) => setLimit(e.target.value)}
          placeholder={
            plan === "FREE" && user.seatPlan
              ? t("admin.users.fromTeam", { limit: planLimits[user.seatPlan] })
              : t("admin.users.fromPlan", { limit: planLimits[plan] })
          }
          className="font-mono max-md:h-11"
        />
      </label>
      <Checkbox
        id={`admin-${user.id}`}
        checked={admin}
        disabled={isSelf}
        onChange={(e) => {
          setAdmin(e.target.checked);
          setConfirming(false);
        }}
        label={t("admin.users.role")}
        className="sm:h-9"
      />
      <div className="flex gap-2 sm:col-span-3">
        <Button type="submit" variant={confirming ? "danger" : "primary"} disabled={saving || Object.keys(changes).length === 0}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {t(confirming ? "admin.users.confirmAdmin" : "admin.users.save")}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone} disabled={saving}>
          {t("admin.users.cancel")}
        </Button>
      </div>
    </form>
  );
}

/** Every player with plan, usage this month and an inline editor for plan, limit and role. */
export function AdminUsersList({
  users,
  selfId,
  planLimits,
  helpHours,
}: {
  users: AdminUserRow[];
  selfId: string;
  planLimits: Record<Plan, string>;
  /** How long a help code works. */
  helpHours: number;
}) {
  const t = useT();
  const [editing, setEditing] = useState<string | null>(null);
  // A help code is being issued or shown (only once): the row stays open until "Done".
  const [codeOpen, setCodeOpen] = useState(false);

  if (users.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={t("admin.users.empty")}
        action={
          <Link href="/admin/users" className={buttonVariants({ variant: "secondary" })}>
            {t("admin.users.showAll")}
          </Link>
        }
        className="rounded-none border-0 bg-transparent shadow-none"
      />
    );
  }

  return (
    <>
      <p
        aria-hidden
        className="flex justify-end gap-3 border-b border-[var(--divider)] px-3 py-1.5 text-xs text-[var(--text-tertiary)] max-sm:hidden sm:px-5"
      >
        {t("admin.users.month")}
        <span className="w-9 max-md:w-11" />
      </p>
      <ul className="divide-y divide-[var(--divider)]">
        {users.map((u) => {
          const limit = u.effectiveLimit;
          const pct = limit != null && limit > 0 ? Math.min(100, (u.usedThisMonth / limit) * 100) : limit === 0 ? 100 : 0;
          const atLimit = limit != null && u.usedThisMonth >= limit;
          return (
            <li key={u.id} className="px-3 py-2.5 sm:px-5">
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="break-all font-semibold text-[var(--text-primary)]">{u.label}</p>
                    <Badge variant={PLAN_BADGE[u.plan]}>{t(PLAN_NAME[u.plan])}</Badge>
                    {u.role === "ADMIN" && (
                      <Badge variant="neutral">
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                        {t("admin.users.admin")}
                      </Badge>
                    )}
                    {u.seatPlan && u.plan === "FREE" && <Badge variant="neutral">{t("admin.users.teamSeat")}</Badge>}
                    {u.monthlyDemoLimit != null && <Badge variant="neutral">{t("admin.users.ownLimit")}</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                    <span className="sm:hidden">
                      <span className={`font-mono tabular-nums ${atLimit ? "text-[var(--warning)]" : "text-[var(--text-secondary)]"}`}>
                        {u.usedThisMonth}/{limit ?? "∞"}
                      </span>{" "}
                      {t("admin.users.monthShort")} ·{" "}
                    </span>
                    {u.faceitNickname && u.faceitNickname !== u.label && <>FACEIT {u.faceitNickname} · </>}
                    {u.steamLinked && <>Steam · </>}
                    {t("admin.users.since")} <MonoDigits>{formatDate(u.createdAt)}</MonoDigits>
                    {u.totalAnalyses > 0 && (
                      <>
                        <span aria-hidden> · </span>
                        {t("admin.users.analyses")} <span className="font-mono tabular-nums">{u.totalAnalyses}</span>
                      </>
                    )}
                    {u.failedAnalyses > 0 && (
                      <>
                        <span aria-hidden> · </span>
                        <Link
                          href={`/admin/analyses?filter=failed&user=${u.id}`}
                          className="relative whitespace-nowrap text-[var(--mistake)] after:absolute after:-inset-x-1 after:-inset-y-3.5 hover:underline"
                        >
                          {t("admin.users.failed")} <span className="font-mono tabular-nums">{u.failedAnalyses}</span>
                        </Link>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 sm:w-64">
                  <div className="min-w-0 flex-1 max-sm:hidden">
                    <p className="text-right text-xs">
                      <span className="sr-only">{t("admin.users.month")} </span>
                      <span
                        className={`font-mono tabular-nums ${atLimit ? "text-[var(--warning)]" : "text-[var(--text-secondary)]"}`}
                      >
                        {u.usedThisMonth}/{limit ?? "∞"}
                      </span>
                    </p>
                    {limit != null && u.usedThisMonth > 0 && (
                      <div
                        role="meter"
                        aria-label={t("admin.users.usage")}
                        aria-valuemin={0}
                        aria-valuemax={limit}
                        aria-valuenow={u.usedThisMonth}
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-4)]"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, background: atLimit ? "var(--warning)" : "var(--accent)" }}
                        />
                      </div>
                    )}
                  </div>
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label={t("admin.users.edit", { name: u.label })}
                    aria-expanded={editing === u.id}
                    disabled={codeOpen}
                    onClick={() => setEditing(editing === u.id ? null : u.id)}
                  >
                    <Pencil className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              </div>
              {editing === u.id && (
                <>
                  {/* Hidden, not gone: unsaved changes are still there afterwards. */}
                  <div hidden={codeOpen}>
                    <UserEditor
                      user={u}
                      isSelf={u.id === selfId}
                      planLimits={planLimits}
                      onDone={() => setEditing(null)}
                    />
                  </div>
                  <HelpCode user={u} hours={helpHours} onOpenChange={setCodeOpen} />
                </>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
