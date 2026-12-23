"use client";

import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { BillingInterval, PaidPlan } from "@/lib/billing/prices";
import { useStripe } from "./use-stripe";

export interface Buyer {
  signedIn: boolean;
  /** Stripe is configured on this server. */
  payments: boolean;
  /** The account already has a paying subscription (changes go through the portal). */
  subscribed: boolean;
}

interface Props {
  plan: PaidPlan;
  interval: BillingInterval;
  buyer: Buyer;
  className?: string;
}

/** "Choose Pro / Team": signing in first when signed out, else Stripe (checkout or portal). */
export function ChoosePlan({ plan, interval, buyer, className }: Props) {
  const t = useT();
  const { busy, choose } = useStripe();
  // Payments off: the buttons are disabled, and a dimmed lime one still reads as the thing to press.
  const variant = plan === "TEAM" && (buyer.payments || !buyer.signedIn) ? "cta" : "secondary";
  const label = t(plan === "TEAM" ? "billing.chooseTeam" : "billing.choosePro");

  if (!buyer.signedIn) {
    const back = interval === "year" ? "/billing?interval=year" : "/billing";
    return (
      <Link href={`/login?callbackUrl=${encodeURIComponent(back)}`} className={buttonVariants({ variant, className })}>
        {label}
      </Link>
    );
  }
  return (
    <Button
      type="button"
      variant={variant}
      className={className}
      disabled={!buyer.payments || busy != null}
      onClick={() => void choose(plan, interval, buyer.subscribed)}
    >
      {busy === plan && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {label}
    </Button>
  );
}
