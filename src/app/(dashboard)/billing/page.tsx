import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowRight, Settings } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { formatLimit, getPlanUsage } from "@/lib/limits";
import { PLAN_NAME, planOffers } from "@/lib/billing/plans";
import { formatMoney, TEAM_SEATS } from "@/lib/billing/prices";
import { grantsPlan, primarySubscription } from "@/lib/billing/state";
import { SEAT_MEMBER_SELECT, teamAccess, toSeatMember } from "@/lib/billing/team-access";
import { syncCheckoutSession } from "@/lib/billing/persist";
import { stripeConfig } from "@/lib/billing/stripe";
import { formatDate } from "@/lib/utils/formatters";
import { Panel, PanelGroup, Studio, StudioHeader } from "@/components/studio";
import { Badge } from "@/components/ui";
import { BillingActions } from "@/components/billing/billing-actions";
import { currentSubscription } from "@/components/billing/current-subscription";
import { LimitsTable } from "@/components/billing/limits-table";
import { BillingNotice } from "@/components/billing/notice";
import { countText, Numbers, teamToolsText } from "@/components/billing/plan-copy";
import { PlanRows } from "@/components/billing/plan-rows";
import { UsageBar } from "@/components/billing/usage-bar";

const STATUS: Record<string, MessageKey> = {
  active: "billing.statusActive",
  trialing: "billing.statusTrialing",
  past_due: "billing.statusPastDue",
  canceled: "billing.statusCanceled",
  unpaid: "billing.statusUnpaid",
  incomplete: "billing.statusIncomplete",
  incomplete_expired: "billing.statusIncomplete",
};

const INVOICE_STATUS: Record<string, MessageKey> = {
  paid: "billing.invoicePaid",
  open: "billing.invoiceOpen",
  void: "billing.invoiceVoid",
  uncollectible: "billing.invoiceVoid",
  draft: "billing.invoiceDraft",
};

interface Props {
  searchParams: Promise<{ checkout?: string; session_id?: string; interval?: string }>;
}

const INLINE_LINK = "inline-flex items-center text-[var(--accent)] hover:text-[var(--accent-hover)] max-md:min-h-11";

/** Plan & billing (S30): the plan with its usage and seats, changing it, invoices. */
export default async function BillingPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login?callbackUrl=/billing");
  const userId = session.user.id;
  const { t, locale } = await getT();
  const params = await searchParams;
  const cfg = stripeConfig();

  // Back from Stripe Checkout: store the subscription now, so the plan is
  // raised even where Stripe's webhooks can't reach the app (a local setup).
  let synced = false;
  if (params.checkout === "success" && params.session_id && cfg) {
    synced = await syncCheckoutSession(cfg, params.session_id, userId).catch((err) => {
      console.error("[billing] checkout sync failed", err);
      return false;
    });
  }

  const [user, usage, teams] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        plan: true,
        stripeCustomerId: true,
        subscriptions: true,
        invoices: { orderBy: { created: "desc" }, take: 24 },
      },
    }),
    getPlanUsage(userId),
    prisma.team.findMany({
      where: { members: { some: { userId } }, AND: { members: { some: { user: { plan: "TEAM" } } } } },
      select: { id: true, name: true, members: { select: SEAT_MEMBER_SELECT } },
      take: 10,
    }),
  ]);
  if (!user) redirect("/login");

  const sub = primarySubscription(user.subscriptions);
  const granting = sub && grantsPlan(sub.status) ? sub : null;
  const covered = teams.map((team) => ({ ...team, access: teamAccess(team.members.map(toSeatMember)) }));
  const paidTeams = covered.filter((team) => team.access.payerId === userId);
  // A seat gives Pro limits, so it says nothing new to an account on Team itself.
  const seatTeam =
    user.plan === "TEAM"
      ? undefined
      : covered.find((team) => team.access.payerId !== userId && team.access.seatedUserIds.includes(userId));

  const notice =
    params.checkout === "success"
      ? synced || user.plan !== "FREE"
        ? { tone: "success" as const, text: t("billing.checkoutSuccess", { plan: t(PLAN_NAME[user.plan]) }) }
        : { tone: "info" as const, text: t("billing.checkoutPending") }
      : params.checkout === "cancel"
        ? { tone: "info" as const, text: t("billing.checkoutCancel") }
        : null;

  // The date goes in mono inside the sentence.
  const [renewal, afterDate] = t(granting?.cancelAtPeriodEnd ? "billing.endsOn" : "billing.renews").split("{date}");
  const status = (value: string) => (STATUS[value] ? t(STATUS[value]) : t("billing.statusOther", { status: value }));
  const offers = planOffers();
  const plans = Object.values(offers).map((o) => ({
    plan: o.plan,
    name: t(PLAN_NAME[o.plan]),
    price: o.price,
    yearlySave: o.yearlySave,
    summary: (
      <Numbers>
        {[
          ...(o.seats > 1 ? [countText(t, locale, "seats", o.seats)] : [countText(t, locale, "analyses", o.monthlyDemos ?? 0)]),
          teamToolsText(t, locale, o),
        ].join(", ")}
      </Numbers>
    ),
  }));

  const openInvoice = user.invoices.find((inv) => inv.status === "open");
  // A shut invoices panel shows what is to pay, else the last payment.
  const invoice = openInvoice ?? user.invoices.at(0);

  return (
    <Studio>
      <StudioHeader
        title={t("billing.title")}
        meta={
          <Link href="/settings" className="inline-flex min-h-11 items-center gap-1.5 hover:text-[var(--text-primary)]">
            <Settings className="h-4 w-4" aria-hidden />
            {t("nav.settings")}
          </Link>
        }
      />

      {(notice || !cfg?.live) && (
        <div className="space-y-2 border-b border-[var(--border)] px-3 py-3 sm:px-5">
          {notice && <BillingNotice tone={notice.tone}>{notice.text}</BillingNotice>}
          {!cfg?.live && <BillingNotice tone={cfg ? "test" : "info"}>{t(cfg ? "billing.testMode" : "billing.notConfigured")}</BillingNotice>}
        </div>
      )}

      <PanelGroup panels={["billing.plan", "billing.zmiana", "billing.limity", "billing.faktury"]}>
        <Panel
          id="billing.plan"
          title={t("billing.current")}
          summary={
            <>
              <span className="font-sans">{t(PLAN_NAME[user.plan])}</span>
              <span>
                {usage.used}/{formatLimit(usage.limit)}
              </span>
            </>
          }
        >
          <div data-testid="billing-current" className="px-3 py-4 sm:px-5 sm:py-5">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 space-y-1 text-sm text-[var(--text-secondary)]">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="font-display text-[28px] font-semibold leading-tight text-[var(--text-primary)]">{t(PLAN_NAME[user.plan])}</h3>
                  {granting && <Badge variant={granting.status === "past_due" ? "warning" : "success"}>{status(granting.status)}</Badge>}
                </div>
                {granting ? (
                  <p>
                    {t(granting.interval === "year" ? "billing.billedYearly" : "billing.billedMonthly")}
                    {granting.currentPeriodEnd && (
                      <>
                        {", "}
                        {renewal}
                        <span className="whitespace-nowrap font-mono text-[var(--text-primary)]">{formatDate(granting.currentPeriodEnd)}</span>
                        {afterDate}
                      </>
                    )}
                  </p>
                ) : sub ? (
                  <p>
                    {t("billing.endedSubscription", { plan: t(PLAN_NAME[sub.plan]) })} {status(sub.status).toLowerCase()}
                  </p>
                ) : (
                  user.plan !== "FREE" && <p>{t("billing.adminPlan")}</p>
                )}
                {granting?.status === "past_due" && <p className="text-[var(--warning)]">{t("billing.pastDueHint")}</p>}
                {seatTeam && (
                  <p>
                    <Link href={`/team/${seatTeam.id}`} className={INLINE_LINK}>
                      {t("billing.seatFrom", { team: seatTeam.name })}
                    </Link>
                  </p>
                )}
              </div>
              {cfg && <BillingActions portal={Boolean(user.stripeCustomerId)} />}
            </div>

            <div className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-[repeat(auto-fit,minmax(240px,1fr))]">
              <UsageBar label={t("billing.usageMonth")} used={usage.used} limit={usage.limit} />
              <UsageBar label={t("billing.usageKept")} used={usage.keptDemos} limit={usage.limits.keptDemos} />
              {paidTeams.map((team) => (
                <UsageBar
                  key={team.id}
                  label={t("billing.usageSeats", { team: team.name })}
                  used={team.access.seatedUserIds.length}
                  limit={team.access.seats}
                  fullIsGood
                  action={<ArrowLink href={`/team/${team.id}`}>{t("billing.openRoster")}</ArrowLink>}
                />
              ))}
              {user.plan === "TEAM" && paidTeams.length === 0 && (
                <div className="text-[13px] text-[var(--text-secondary)]">
                  <p>
                    <Numbers>{t("billing.noTeamYet", { seats: countText(t, locale, "seats", TEAM_SEATS) })}</Numbers>
                  </p>
                  <ArrowLink href="/team">{t("billing.createTeam")}</ArrowLink>
                </div>
              )}
            </div>
          </div>
        </Panel>

        <PlanRows
          rows={plans}
          currentPlan={user.plan}
          buyer={{ signedIn: true, payments: Boolean(cfg), subscription: currentSubscription(user.subscriptions) }}
          initialInterval={params.interval === "year" || granting?.interval === "year" ? "year" : "month"}
        />

        <Panel
          id="billing.limity"
          title={t("billing.limitsTitle")}
          summary={
            Number.isFinite(usage.limit) ? (
              <Numbers>{countText(t, locale, "analyses", usage.limit)}</Numbers>
            ) : (
              <span className="font-sans">{t("billing.unlimited")}</span>
            )
          }
        >
          <div className="px-3 py-3 sm:px-5">
            <LimitsTable current={usage.plan} />
          </div>
        </Panel>

        <Panel
          id="billing.faktury"
          title={t("billing.invoicesTitle")}
          summary={
            <>
              {openInvoice && <Badge variant="warning" className="font-sans">{t("billing.invoiceOpen")}</Badge>}
              {invoice && !openInvoice && <span className="font-normal text-[var(--text-secondary)]">{formatDate(invoice.created)}</span>}
              <span>{invoice ? formatMoney(charged(invoice), invoice.currency) : "0"}</span>
            </>
          }
        >
          {user.invoices.length === 0 ? (
            <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("billing.invoicesEmpty")}</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t("billing.invoiceNumber")}</th>
                    <th>{t("billing.invoiceDate")}</th>
                    <th>{t("billing.invoiceAmount")}</th>
                    <th>{t("billing.invoiceStatus")}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {user.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="font-mono">{inv.number ?? "—"}</td>
                      <td className="font-mono">{formatDate(inv.created)}</td>
                      <td className="font-mono tabular-nums">{formatMoney(charged(inv), inv.currency)}</td>
                      <td>
                        <Badge variant={inv.status === "paid" ? "success" : inv.status === "open" ? "warning" : "neutral"}>
                          {INVOICE_STATUS[inv.status] ? t(INVOICE_STATUS[inv.status]) : inv.status}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap text-right">
                        {inv.hostedUrl && (
                          <a href={inv.hostedUrl} target="_blank" rel="noopener noreferrer" className={INLINE_LINK}>
                            {t("billing.invoiceView")}
                          </a>
                        )}
                        {inv.pdfUrl && (
                          <a href={inv.pdfUrl} target="_blank" rel="noopener noreferrer" className={`ml-3 ${INLINE_LINK}`}>
                            {t("billing.invoicePdf")}
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </PanelGroup>
    </Studio>
  );
}

/** What the invoice took, or asks for. */
function charged(inv: { status: string; amountPaid: number; amountDue: number }): number {
  return inv.status === "paid" ? inv.amountPaid : inv.amountDue;
}

function ArrowLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={`gap-1 text-[13px] ${INLINE_LINK}`}>
      {children}
      <ArrowRight className="h-3.5 w-3.5" aria-hidden />
    </Link>
  );
}
