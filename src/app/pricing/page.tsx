import type { Metadata } from "next";
import Link from "next/link";
import { getServerSession } from "next-auth";
import { ArrowLeft, Crosshair } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { planOffers } from "@/lib/billing/plans";
import { stripeConfig } from "@/lib/billing/stripe";
import { MAX_MEMBERS } from "@/lib/team/roster";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { buttonVariants } from "@/components/ui";
import { currentSubscription } from "@/components/billing/current-subscription";
import { LimitsTable } from "@/components/billing/limits-table";
import { BillingNotice } from "@/components/billing/notice";
import { countText, teamToolsText, Numbers } from "@/components/billing/plan-copy";
import { PlanPreviews } from "@/components/billing/plan-previews";
import { PricingFooter } from "@/components/billing/pricing-footer";
import { PricingPlans } from "@/components/billing/pricing-plans";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: `${t("billing.pricingTitle")} — CS2 Analyst`, description: t("billing.pricingDescription") };
}

/** Public pricing (S30): the Team plan with its tools, then Free and Pro. */
export default async function PricingPage() {
  const { t, locale } = await getT();
  const session = await getServerSession(authOptions);
  const user = session?.user?.id
    ? await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { plan: true, subscriptions: { select: { status: true, plan: true, interval: true, updatedAt: true } } },
      })
    : null;
  const cfg = stripeConfig();
  const offers = planOffers();
  const { team, seats } = offers.TEAM;

  const features = {
    FREE: [`${countText(t, locale, "analyses", offers.FREE.monthlyDemos ?? 0)}, ${countText(t, locale, "kept", offers.FREE.keptDemos)}`, teamToolsText(t, locale, offers.FREE)],
    PRO: [`${countText(t, locale, "analyses", offers.PRO.monthlyDemos ?? 0)}, ${countText(t, locale, "kept", offers.PRO.keptDemos)}`, teamToolsText(t, locale, offers.PRO)],
    TEAM: [
      t("billing.teamAnalyses", { n: offers.PRO.monthlyDemos ?? 0 }),
      countText(t, locale, "panel", team.matches),
      `${countText(t, locale, "rivals", team.rivals)}, ${countText(t, locale, "boards", team.boards)}`,
    ],
  };
  const rich = (lines: string[]) => lines.map((line) => <Numbers key={line}>{line}</Numbers>);

  return (
    <main className="min-h-dvh px-4 py-4 md:px-6 md:py-7">
      <div className="mx-auto w-full max-w-[1072px]">
        <div className="mb-4 flex items-center justify-between gap-3 md:mb-7">
          <Link href="/" className="flex min-h-11 min-w-0 items-center gap-2.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
            <ArrowLeft className="h-[18px] w-[18px] shrink-0" aria-hidden />
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]">
              <Crosshair className="h-4 w-4 text-[var(--on-accent)]" strokeWidth={2.5} aria-hidden />
            </span>
            <span className="truncate">CS2 Analyst</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <LanguageSwitcher size="sm" />
            {user && (
              <Link href="/billing" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                {t("nav.billing")}
              </Link>
            )}
          </div>
        </div>

        <PricingPlans
          title={t("billing.pricingHeading")}
          notice={
            (!cfg || !cfg.live) && (
              <div className="mb-4 sm:mb-5">
                <BillingNotice tone={cfg ? "test" : "info"}>{t(cfg ? "billing.testMode" : "billing.notOnSale")}</BillingNotice>
              </div>
            )
          }
          offers={offers}
          features={{ FREE: rich(features.FREE), PRO: rich(features.PRO), TEAM: rich(features.TEAM) }}
          seats={{
            label: countText(t, locale, "seats", seats),
          }}
          buyer={{
            signedIn: user != null,
            payments: cfg != null,
            subscription: currentSubscription(user?.subscriptions ?? []),
          }}
          currentPlan={user?.plan ?? null}
          previews={<PlanPreviews />}
        />

        <PricingFooter
          items={[
            { id: "cancel", label: t("billing.faqCancelQ"), body: t("billing.faqCancelA") },
            { id: "invoice", label: t("billing.faqInvoiceQ"), body: t("billing.faqInvoiceA") },
            { id: "seats", label: t("billing.faqTeamQ"), body: `${t("billing.faqTeamA", { seats: countText(t, locale, "seats", seats) })} ${t("billing.seatsOver", { from: seats + 1, to: MAX_MEMBERS })}` },
            { id: "limits", label: t("billing.limitsTitle"), body: <LimitsTable current={user?.plan} /> },
          ]}
        >
          <Link href="/terms" className="inline-flex min-h-11 items-center hover:text-[var(--text-primary)]">{t("legal.terms")}</Link>
          <Link href="/privacy" className="inline-flex min-h-11 items-center hover:text-[var(--text-primary)]">{t("legal.privacy")}</Link>
        </PricingFooter>
      </div>
    </main>
  );
}
