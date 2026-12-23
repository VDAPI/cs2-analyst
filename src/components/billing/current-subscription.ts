import type { Plan } from "@prisma/client";
import { isBillingInterval } from "@/lib/billing/prices";
import { grantsPlan, primarySubscription } from "@/lib/billing/state";
import type { Buyer } from "./choose-plan";

/** What the account pays for now, for the plan buttons (server only: state.ts reads node:crypto). */
export function currentSubscription(
  subs: { plan: Plan; interval: string; status: string; updatedAt: Date }[]
): Buyer["subscription"] {
  const sub = primarySubscription(subs);
  if (!sub || !grantsPlan(sub.status)) return null;
  return { plan: sub.plan, interval: isBillingInterval(sub.interval) ? sub.interval : "month" };
}
