/**
 * What /pricing and /billing show for each plan (S30), from PLAN_LIMITS, the
 * team limits and the prices, so a change to any of them shows up by itself.
 * Pure and serialisable (passed to client components).
 */
import type { Plan } from "@prisma/client";
import { PLAN_LIMITS } from "@/lib/limits";
import { priceAmount, TEAM_SEATS, yearlySavingPercent, type BillingInterval } from "./prices";
import { FREE_TEAM_LIMITS, PAID_TEAM_LIMITS, type TeamLimits } from "./team-access";

export interface PlanOffer {
  plan: Plan;
  /** Cents per interval; 0 for Free. */
  price: Record<BillingInterval, number>;
  /** Percent saved yearly (0 for Free). */
  yearlySave: number;
  /** null = unlimited. */
  monthlyDemos: number | null;
  keptDemos: number;
  batchSize: number;
  uploadFiles: number;
  /** Accounts the plan covers, the payer included. */
  seats: number;
  /** What the buyer's team may use. */
  team: TeamLimits;
}

export function planOffers(): Record<Plan, PlanOffer> {
  const offer = (plan: Plan): PlanOffer => {
    const l = PLAN_LIMITS[plan];
    const paid = plan !== "FREE";
    return {
      plan,
      price: {
        month: paid ? priceAmount(plan, "month") : 0,
        year: paid ? priceAmount(plan, "year") : 0,
      },
      yearlySave: paid ? yearlySavingPercent(plan) : 0,
      monthlyDemos: Number.isFinite(l.monthlyDemos) ? l.monthlyDemos : null,
      keptDemos: l.keptDemos,
      batchSize: l.batchSize,
      uploadFiles: l.uploadFiles,
      seats: plan === "TEAM" ? TEAM_SEATS : 1,
      team: plan === "TEAM" ? PAID_TEAM_LIMITS : FREE_TEAM_LIMITS,
    };
  };
  return { FREE: offer("FREE"), PRO: offer("PRO"), TEAM: offer("TEAM") };
}

export const PLAN_NAME = {
  FREE: "billing.planFree",
  PRO: "billing.planPro",
  TEAM: "billing.planTeam",
} as const satisfies Record<Plan, string>;
