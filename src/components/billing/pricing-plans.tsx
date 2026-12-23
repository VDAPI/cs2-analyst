"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeftRight, ClipboardList, Check, User } from "lucide-react";
import type { Plan } from "@prisma/client";
import { Studio } from "@/components/studio";
import { Badge, buttonVariants } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { PlanOffer } from "@/lib/billing/plans";
import { formatMoney, type BillingInterval } from "@/lib/billing/prices";
import { cn } from "@/lib/utils/cn";
import { ChoosePlan, switchesPeriod, type Buyer } from "./choose-plan";
import { IntervalSwitch } from "./interval-switch";

interface Props {
  title: string;
  /** Test mode / payments off, under the title. */
  notice: ReactNode;
  offers: Record<Plan, PlanOffer>;
  /** What each plan gives, one short line each (rendered on the server). */
  features: Record<Plan, ReactNode[]>;
  /** "7 miejsc", "Osoby 8–10: …". */
  seats: { label: string };
  buyer: Buyer;
  currentPlan: Plan | null;
  /** The four tool previews on the Team card. */
  previews: ReactNode;
}

/** The Team card with its previews, then Free and Pro; one monthly / yearly switch for all. */
export function PricingPlans({ title, notice, offers, features, seats, buyer, currentPlan, previews }: Props) {
  const t = useT();
  const [interval, setBillingInterval] = useState<BillingInterval>(buyer.subscription?.interval ?? "month");
  const per = t(interval === "month" ? "billing.perMonth" : "billing.perYear");
  const team = offers.TEAM;

  /** Paid for already, in the period on the switch. */
  const owned = (plan: Plan) => currentPlan === plan && !switchesPeriod(buyer, plan, interval);
  const ownPlan = (
    <Link href="/billing" className={buttonVariants({ variant: "secondary", className: "shrink-0" })}>
      {t("billing.current")}
    </Link>
  );

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:mb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <h1 className="font-display text-[25px] font-semibold leading-tight text-[var(--text-primary)] md:text-[34px]">
          {title}
        </h1>
        <IntervalSwitch value={interval} onChange={setBillingInterval} yearlySave={team.yearlySave} />
      </div>
      {notice}

      <Studio inset>
        <section
          data-plan="TEAM"
          aria-labelledby="plan-team"
          className="grid lg:grid-cols-[320px_minmax(0,1fr)]"
        >
          <div className="flex flex-col gap-3 border-[var(--border)] p-[18px] max-lg:border-b md:p-6 lg:gap-3.5 lg:border-r">
            <div className="flex items-center justify-between gap-2">
              <h2 id="plan-team" className="font-display text-2xl font-semibold text-[var(--text-primary)]">
                {t("billing.planTeam")}
              </h2>
              <Badge variant="lime">{seats.label}</Badge>
            </div>
            <p>
              <span className="font-mono text-5xl font-bold leading-none tracking-tight tabular-nums text-[var(--text-primary)]">
                {formatMoney(team.price[interval])}
              </span>
              <span className="ml-1.5 text-sm font-medium text-[var(--text-tertiary)]">{per}</span>
            </p>
            <p className="-mt-1 text-[13px] text-[var(--text-tertiary)]">
              {interval === "month"
                ? t("billing.orYearly", { amount: formatMoney(team.price.year) })
                : t("billing.yearlyEquivalent", { amount: formatMoney(Math.round(team.price.year / 12)) })}
            </p>

            <div aria-hidden className="flex flex-wrap gap-1.5">
              {Array.from({ length: team.seats }, (_, i) => {
                const extra = i - (team.seats - 2);
                return (
                  <span
                    key={i}
                    className={cn(
                      "grid h-8 w-8 place-items-center rounded-full text-[13px] font-semibold",
                      extra < 0
                        ? "bg-[var(--accent-muted)] text-[var(--accent)]"
                        : "bg-[var(--surface-3)] text-[var(--text-secondary)]"
                    )}
                  >
                    {extra < 0 ? <User className="h-4 w-4" /> : extra === 0 ? <ArrowLeftRight className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}
                  </span>
                );
              })}
            </div>
            <p className="-mt-1 text-[13px] text-[var(--text-tertiary)]">{t("billing.seatsPlayers", { n: team.seats - 2 })}</p>

            <ul className="grid gap-2 text-sm text-[var(--text-secondary)]">
              {features.TEAM.map((f, i) => (
                <li key={i} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-2)]" aria-hidden />
                  <span className="min-w-0 text-balance">{f}</span>
                </li>
              ))}
            </ul>

            <p className="mt-auto flex items-baseline justify-between gap-2 border-t border-[var(--border)] pt-3 text-[13px] text-[var(--text-tertiary)]">
              {t("billing.proSeparately", { n: team.seats })}
              <span className="font-mono text-[15px] tabular-nums text-[var(--text-secondary)]">
                {formatMoney(offers.PRO.price[interval] * team.seats)}
              </span>
            </p>
            {owned("TEAM") ? ownPlan : <ChoosePlan plan="TEAM" interval={interval} buyer={buyer} className="h-[46px] w-full" />}
          </div>
          {previews}
        </section>

        <div className="grid grid-cols-2 divide-x divide-[var(--border)] border-t border-[var(--border)]">
          {(["FREE", "PRO"] as const).map((plan) => (
            <section
              key={plan}
              data-plan={plan}
              aria-labelledby={`plan-${plan}`}
              className="flex min-w-0 flex-col gap-2.5 p-3 sm:p-3.5 lg:flex-row lg:items-center lg:gap-5 lg:px-5 lg:py-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 lg:block">
                <h2 id={`plan-${plan}`} className="font-display text-base font-semibold text-[var(--text-primary)]">
                  {t(plan === "FREE" ? "billing.planFree" : "billing.planPro")}
                </h2>
                <p className="whitespace-nowrap">
                  <span className="font-mono text-xl font-bold leading-tight tabular-nums text-[var(--text-primary)] lg:text-2xl">
                    {formatMoney(offers[plan].price[interval])}
                  </span>
                  {plan === "PRO" && <span className="ml-1 text-xs text-[var(--text-tertiary)]">{per}</span>}
                </p>
              </div>
              <ul className="grid min-w-0 flex-1 content-start gap-1 text-[13px] text-[var(--text-secondary)]">
                {features[plan].map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
              {owned(plan) ? (
                ownPlan
              ) : plan === "PRO" ? (
                <ChoosePlan plan="PRO" interval={interval} buyer={buyer} className="shrink-0 px-3 sm:px-[18px]" />
              ) : (
                !buyer.signedIn && (
                  <Link href="/register" className={buttonVariants({ variant: "secondary", className: "shrink-0 px-3 sm:px-[18px]" })}>
                    {t("billing.startFree")}
                  </Link>
                )
              )}
            </section>
          ))}
        </div>
      </Studio>
    </>
  );
}
