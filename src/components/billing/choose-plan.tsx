"use client";

import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { Plan } from "@prisma/client";
import { Button, buttonVariants } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { BillingInterval, PaidPlan } from "@/lib/billing/prices";
import { withCallback } from "@/lib/safe-callback";
import { useStripe } from "./use-stripe";

export interface Buyer {
  signedIn: boolean;
  /** Stripe is configured on this server. */
  payments: boolean;
  /** What the account pays for now (changes go through the portal), null without a paying subscription. */
  subscription: { plan: Plan; interval: BillingInterval } | null;
}

/** The viewer pays for this very plan, but for the other billing period. */
export function switchesPeriod({ subscription }: Buyer, plan: Plan, interval: BillingInterval): boolean {
  return subscription?.plan === plan && subscription.interval !== interval;
}

interface Props {
  plan: PaidPlan;
  interval: BillingInterval;
  buyer: Buyer;
  className?: string;
}

/** "Choose Pro / Team" or "Switch to yearly": Stripe checkout or portal, creating an account first when signed out. */
export function ChoosePlan({ plan, interval, buyer, className }: Props) {
  const t = useT();
  const { busy, choose } = useStripe();
  const switching = switchesPeriod(buyer, plan, interval);
  // Payments off: the buttons are disabled, and a dimmed lime one still reads as the thing to press.
  const variant = plan === "TEAM" && !switching && (buyer.payments || !buyer.signedIn) ? "cta" : "secondary";
  const label = switching
    ? t(interval === "year" ? "billing.switchToYearly" : "billing.switchToMonthly")
    : t(plan === "TEAM" ? "billing.chooseTeam" : "billing.choosePro");

  if (!buyer.signedIn) {
    // One way in is enough: with payments off every button would open the same free account.
    if (!buyer.payments && plan === "PRO") return null;
    // With payments off there is nothing to buy after signing up, so the link doesn't promise a plan.
    const back = interval === "year" ? "/billing?interval=year" : "/billing";
    return (
      <Link href={withCallback("/register", buyer.payments ? back : null)} className={buttonVariants({ variant, className })}>
        {buyer.payments ? label : t("billing.startFreeAccount")}
      </Link>
    );
  }
  return (
    <Button
      type="button"
      variant={variant}
      className={className}
      disabled={!buyer.payments || busy != null}
      onClick={() => void choose(plan, interval, buyer.subscription != null)}
    >
      {busy === plan && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {label}
    </Button>
  );
}
