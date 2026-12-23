/**
 * Subscriptions and income for the admin panel. Pure, so `npm run test:admin`
 * covers it. Amounts are list prices (`prices.ts`): the stored rows carry no
 * amount, so discounts, tax and an older price are not in the monthly income;
 * payments received come from the invoices and are exact.
 */
import type { Plan } from "@prisma/client";
import { isBillingInterval, isPaidPlan, priceAmount, type BillingInterval, type PaidPlan } from "@/lib/billing/prices";
import { dayKey } from "./metrics";

const DAY_MS = 86_400_000;
export const BILLING_WINDOW_DAYS = 30;

/** Stripe tried the card and it did not go through; the money is still owed. */
export const OVERDUE_STATUSES = ["past_due", "unpaid"];

export interface SubscriptionRow {
  plan: Plan;
  interval: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
  createdAt: Date;
}

export interface IncomeLine {
  plan: PaidPlan;
  interval: BillingInterval;
  count: number;
  /** List price per interval, in cents. */
  cents: number;
}

export interface BillingSummary {
  /** Paid up. Overdue ones are not in here. */
  paying: number;
  overdue: number;
  /** Paid up or overdue, by plan. */
  byPlan: Record<PaidPlan, number>;
  /** Paid-up subscriptions started in the last 30 days. */
  new30d: number;
  /** Cents a month from the paid-up ones, a yearly price spread over 12 months. */
  monthlyCents: number;
  /** What monthlyCents is made of. */
  lines: IncomeLine[];
  /** Cancelled, still running, over within 30 days. */
  ending30d: number;
}

export function billingSummary(subs: SubscriptionRow[], now: Date = new Date()): BillingSummary {
  const out: BillingSummary = {
    paying: 0,
    overdue: 0,
    byPlan: { TEAM: 0, PRO: 0 },
    new30d: 0,
    monthlyCents: 0,
    lines: [],
    ending30d: 0,
  };
  const windowMs = BILLING_WINDOW_DAYS * DAY_MS;
  for (const s of subs) {
    const { plan } = s;
    const overdue = OVERDUE_STATUSES.includes(s.status);
    if (!isPaidPlan(plan) || (s.status !== "active" && !overdue)) continue;
    out.byPlan[plan]++;
    const end = s.currentPeriodEnd?.getTime();
    if (s.cancelAtPeriodEnd && end != null && end > now.getTime() && end <= now.getTime() + windowMs) out.ending30d++;
    if (overdue) {
      out.overdue++;
      continue;
    }
    out.paying++;
    if (s.createdAt.getTime() >= now.getTime() - windowMs) out.new30d++;
    const interval = isBillingInterval(s.interval) ? s.interval : "month";
    const line = out.lines.find((l) => l.plan === plan && l.interval === interval);
    if (line) line.count++;
    else out.lines.push({ plan, interval, count: 1, cents: priceAmount(plan, interval) });
  }
  out.lines.sort((a, b) => b.plan.localeCompare(a.plan) || a.interval.localeCompare(b.interval));
  out.monthlyCents = Math.round(
    out.lines.reduce((sum, l) => sum + (l.count * l.cents) / (l.interval === "year" ? 12 : 1), 0)
  );
  return out;
}

export interface MoneyAmount {
  currency: string;
  cents: number;
}

/** Money received on invoices of the current calendar month (Warsaw), per currency. */
export function paidThisMonth(
  invoices: { created: Date; amountPaid: number; currency: string }[],
  now: Date = new Date()
): MoneyAmount[] {
  const month = dayKey(now).slice(0, 7);
  const sums = new Map<string, number>();
  for (const i of invoices) {
    if (i.amountPaid <= 0 || dayKey(i.created).slice(0, 7) !== month) continue;
    const currency = i.currency.toLowerCase();
    sums.set(currency, (sums.get(currency) ?? 0) + i.amountPaid);
  }
  return [...sums].map(([currency, cents]) => ({ currency, cents }));
}
