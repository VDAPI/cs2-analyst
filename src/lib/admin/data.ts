/**
 * DB reads for the admin panel (server only).
 */
import { helpCodeRefusal, type HelpCodeRefusal } from "@/lib/account/recovery";
import type { ParseStatus, Plan, Prisma, UploadSource, UserRole } from "@prisma/client";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { PRO_POOL_EMAIL } from "@/lib/norms/pro-pool";
import { countedThisMonth, effectiveMonthlyLimit, formatLimit, PLAN_LIMITS, teamSeatsFor } from "@/lib/limits";
import { stripeConfig } from "@/lib/billing/stripe";
import { effectivePlan, GRANTING_STATUSES } from "@/lib/billing/state";
import { isPaidPlan, priceAmount, type PaidPlan } from "@/lib/billing/prices";
import { failureReason, needsNewFile } from "@/lib/uploads/failure";
import { billingSummary, OVERDUE_STATUSES, paidThisMonth, type BillingSummary, type MoneyAmount } from "./billing-summary";
import { buildIssues, FAILED_ISSUE_DAYS, isPlayerFileError, type AnalysisIssue, type IssueList } from "./issues";
import type { QueueStats } from "./queue-stats";
import type { ServerConfig } from "./server-config";
import { dailyCounts, dayKey, isStuck, parseTimeSummary, STUCK_AFTER_MS, type DailyCount, type ParseTimeSummary } from "./metrics";

const DAY_MS = 86_400_000;
export const METRIC_DAYS = 30;

const IN_FLIGHT: ParseStatus[] = ["QUEUED", "DOWNLOADING", "PARSING"];

function stuckWhere(now: Date): Prisma.DemoUploadWhereInput {
  return {
    deletedAt: null,
    status: { in: IN_FLIGHT },
    updatedAt: { lt: new Date(now.getTime() - STUCK_AFTER_MS) },
  };
}

/**
 * Recent failures the admin can do something about, newest first. The reason is
 * read from the error text, so the choice is made here and not in the query.
 */
const failuresToHandle = cache(async (now: Date) => {
  const failed = await prisma.demoUpload.findMany({
    where: {
      deletedAt: null,
      status: "FAILED",
      updatedAt: { gte: new Date(now.getTime() - FAILED_ISSUE_DAYS * DAY_MS) },
    },
    orderBy: { updatedAt: "desc" },
    select: { id: true, error: true, updatedAt: true },
  });
  return failed.filter((u) => !isPlayerFileError(u.error));
});

export interface AdminOverview {
  users: { total: number; new7d: number };
  analyses: {
    today: number;
    last7d: number;
    failed7d: number;
    daily: DailyCount[];
  };
  parse7d: ParseTimeSummary;
  parse30d: ParseTimeSummary;
}

export async function getAdminOverview(now: Date = new Date()): Promise<AdminOverview> {
  const since30 = new Date(now.getTime() - (METRIC_DAYS + 1) * DAY_MS);
  const since7 = new Date(now.getTime() - 7 * DAY_MS);

  const [total, new7d, recent] = await Promise.all([
    prisma.user.count({ where: REAL_USER }),
    prisma.user.count({ where: { AND: [REAL_USER, { createdAt: { gte: since7 } }] } }),
    prisma.demoUpload.findMany({
      // Uploads cancelled before they finished keep their in-flight status
      // forever; leave them out (finished analyses deleted later still count).
      where: {
        createdAt: { gte: since30 },
        OR: [{ deletedAt: null }, { status: { notIn: IN_FLIGHT } }],
      },
      select: { createdAt: true, status: true, parseMs: true },
    }),
  ]);

  const daily = dailyCounts(recent, METRIC_DAYS, now);
  const todayKey = dayKey(now);
  const in7 = recent.filter((u) => u.createdAt >= since7);
  const parseMs = (rows: typeof recent) =>
    rows.filter((u) => u.status === "COMPLETED" && u.parseMs != null).map((u) => u.parseMs as number);

  return {
    users: { total, new7d },
    analyses: {
      today: recent.filter((u) => dayKey(u.createdAt) === todayKey).length,
      last7d: in7.length,
      failed7d: in7.filter((u) => u.status === "FAILED").length,
      daily,
    },
    parse7d: parseTimeSummary(parseMs(in7)),
    parse30d: parseTimeSummary(parseMs(recent)),
  };
}

/** Rows on /admin/analyses. */
export const ADMIN_UPLOAD_ROWS = 100;

/** "todo" lists exactly what the navigation badge counts. */
export type AdminUploadFilter = "todo" | "failed" | "all";

export interface AdminUploadRow {
  id: string;
  fileName: string;
  source: UploadSource;
  status: ParseStatus;
  stuck: boolean;
  error: string | null;
  map: string | null;
  matchId: string | null;
  parseMs: number | null;
  retries: number;
  /**
   * The .dem is still stored, or FACEIT / Valve's replay link can download it
   * again, and the file itself is not what failed.
   */
  retryable: boolean;
  /** Retrying downloads the demo from FACEIT first, which is another worker's job. */
  fromFaceit: boolean;
  createdAt: string;
  updatedAt: string;
  user: { id: string; label: string };
}

/** `userId` narrows the list to one account. */
export async function getAdminUploads(filter: AdminUploadFilter, userId?: string, now: Date = new Date()): Promise<AdminUploadRow[]> {
  const where: Prisma.DemoUploadWhereInput =
    filter === "todo"
      ? { OR: [stuckWhere(now), { id: { in: (await failuresToHandle(now)).map((u) => u.id) } }] }
      : { deletedAt: null, ...(filter === "failed" ? { status: "FAILED" } : {}) };
  return loadUploads({ AND: [where, userId ? { userId } : {}] }, ADMIN_UPLOAD_ROWS, now);
}

async function loadUploads(where: Prisma.DemoUploadWhereInput, take: number, now: Date): Promise<AdminUploadRow[]> {
  const rows = await prisma.demoUpload.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take,
    include: {
      user: { select: { id: true, email: true, name: true, faceitNickname: true } },
      match: { select: { map: true } },
      steamMatch: { select: { demoUrl: true, userId: true } },
    },
  });

  const faceitDownloads = Boolean(process.env.FACEIT_DOWNLOADS_API_KEY);
  return rows.map((u) => ({
    id: u.id,
    fileName: u.fileName,
    source: u.source,
    status: u.status,
    stuck: isStuck(u, now),
    error: u.error,
    map: u.match?.map ?? null,
    matchId: u.matchId,
    parseMs: u.parseMs,
    retries: u.retries,
    // Same paths as retryUpload().
    retryable:
      !(u.status === "FAILED" && needsNewFile(failureReason(u.error))) &&
      (Boolean(u.fileUrl && !u.demoDeletedAt) ||
        Boolean(u.faceitMatchId && faceitDownloads) ||
        Boolean(u.steamMatch?.demoUrl && u.steamMatch.userId === u.userId)),
    fromFaceit: !(u.fileUrl && !u.demoDeletedAt) && Boolean(u.faceitMatchId && faceitDownloads),
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
    user: {
      id: u.user.id,
      label: userLabel(u.user),
    },
  }));
}

function userLabel(u: { id: string; email: string | null; name: string | null; faceitNickname: string | null }): string {
  return u.email ?? u.faceitNickname ?? u.name ?? u.id;
}

/**
 * `failed` is the badge in the panel's navigation: analyses waiting for the
 * admin (recent failures that are not the player's file + stuck), the same ones the overview lists.
 * `failedAll` counts every failure, of one account with `userId`.
 */
export async function countAdminUploads(userId?: string, now: Date = new Date()) {
  const [toHandle, failedAll, stuck] = await Promise.all([
    failuresToHandle(now),
    prisma.demoUpload.count({ where: { deletedAt: null, status: "FAILED", ...(userId ? { userId } : {}) } }),
    prisma.demoUpload.count({ where: stuckWhere(now) }),
  ]);
  return { failed: toHandle.length + stuck, failedAll, stuck };
}

/** Failed and stuck analyses listed, each; the rest is one link away. */
const ISSUE_ROWS = 5;
const OVERDUE_ROWS = 20;

/** Everything the overview asks the admin to look at. */
export async function getAdminIssues(
  queue: QueueStats,
  required: ServerConfig["required"],
  now: Date = new Date()
): Promise<IssueList> {
  const hourAgo = new Date(now.getTime() - 3_600_000);
  const overdueWhere: Prisma.BillingSubscriptionWhereInput = { status: { in: OVERDUE_STATUSES }, plan: { not: "FREE" } };

  const [failed, stuck, stuckSpan, overdue, overdueSpan, added, finished] = await Promise.all([
    failuresToHandle(now).then(async (all) => ({
      rows: await loadUploads({ id: { in: all.slice(0, ISSUE_ROWS).map((u) => u.id) } }, ISSUE_ROWS, now),
      total: all.length,
      oldest: all.at(-1)?.updatedAt ?? null,
    })),
    loadUploads(stuckWhere(now), ISSUE_ROWS, now),
    prisma.demoUpload.aggregate({ where: stuckWhere(now), _count: { _all: true }, _min: { updatedAt: true } }),
    prisma.billingSubscription.findMany({
      where: overdueWhere,
      orderBy: { updatedAt: "desc" },
      take: OVERDUE_ROWS,
      include: { user: { select: { id: true, email: true, name: true, faceitNickname: true } } },
    }),
    prisma.billingSubscription.aggregate({ where: overdueWhere, _count: { _all: true }, _min: { updatedAt: true } }),
    prisma.demoUpload.count({ where: { createdAt: { gte: hourAgo }, deletedAt: null } }),
    prisma.demoUpload.count({ where: { updatedAt: { gte: hourAgo }, status: { in: ["COMPLETED", "FAILED"] } } }),
  ]);

  const toIssue = (r: AdminUploadRow): AnalysisIssue => ({
    id: r.id,
    fileName: r.fileName,
    user: r.user.label,
    at: new Date(r.updatedAt),
    retryable: r.retryable,
    fromFaceit: r.fromFaceit,
    error: r.error,
  });
  return buildIssues({
    redisOk: queue.ok,
    required,
    deadWorkers: [
      ...(queue.workers["demo-parse"] === "down" ? (["demo-parse"] as const) : []),
      // Without the Downloads API key nothing is ever queued for this worker.
      ...(queue.workers["faceit-demo-download"] === "down" && process.env.FACEIT_DOWNLOADS_API_KEY
        ? (["faceit-demo-download"] as const)
        : []),
    ],
    queue: queue.ok ? { waiting: queue.queues.reduce((s, q) => s + q.waiting, 0), added, finished } : null,
    failed: { ...failed, rows: failed.rows.map(toIssue) },
    stuck: { rows: stuck.map(toIssue), total: stuckSpan._count._all, oldest: stuckSpan._min.updatedAt },
    overdue: {
      rows: overdue.flatMap((s) =>
        isPaidPlan(s.plan)
          ? [
              {
                id: s.id,
                plan: s.plan,
                cents: priceAmount(s.plan, s.interval === "year" ? "year" : "month"),
                user: userLabel(s.user),
                at: s.updatedAt,
              },
            ]
          : []
      ),
      total: overdueSpan._count._all,
      oldest: overdueSpan._min.updatedAt,
    },
  });
}

export interface AdminBilling extends BillingSummary {
  /** From the key: test and live payments look the same in the database. */
  mode: "off" | "test" | "live";
  paid: MoneyAmount[];
  /** Paid plans set by hand on /admin/users: no running subscription, so no income. */
  manual: Record<PaidPlan, number>;
}

export async function getAdminBilling(now: Date = new Date()): Promise<AdminBilling> {
  const [subs, invoices, manual] = await Promise.all([
    prisma.billingSubscription.findMany({
      where: { status: { in: ["active", ...OVERDUE_STATUSES] } },
      select: { plan: true, interval: true, status: true, cancelAtPeriodEnd: true, currentPeriodEnd: true, createdAt: true },
    }),
    prisma.billingInvoice.findMany({
      where: { created: { gte: new Date(now.getTime() - 32 * DAY_MS) }, amountPaid: { gt: 0 } },
      select: { created: true, amountPaid: true, currency: true },
    }),
    prisma.user.groupBy({
      by: ["plan"],
      where: { plan: { not: "FREE" }, subscriptions: { none: { status: { in: [...GRANTING_STATUSES] } } } },
      _count: { _all: true },
    }),
  ]);
  const stripe = stripeConfig();
  const manualOf = (plan: PaidPlan) => manual.find((m) => m.plan === plan)?._count._all ?? 0;
  return {
    ...billingSummary(subs, now),
    mode: !stripe ? "off" : stripe.live ? "live" : "test",
    paid: paidThisMonth(invoices, now),
    manual: { TEAM: manualOf("TEAM"), PRO: manualOf("PRO") },
  };
}

export interface AdminUserRow {
  id: string;
  label: string;
  email: string | null;
  faceitNickname: string | null;
  steamLinked: boolean;
  plan: Plan;
  /** A live subscription sets the plan; a change by hand would be undone by the next sync. */
  planFromStripe: boolean;
  role: UserRole;
  monthlyDemoLimit: number | null;
  /** Limits a seat in a paid team gives, null without one. */
  seatPlan: Plan | null;
  /** Limit in force: the override, or the default of the plan or team seat (null = no limit). */
  effectiveLimit: number | null;
  usedThisMonth: number;
  totalAnalyses: number;
  failedAnalyses: number;
  createdAt: string;
  /** Why a help code can't be issued for this account. */
  helpRefusal: HelpCodeRefusal | null;
  /** The newest code an admin issued for a forgotten password. */
  lastHelpCode: { at: string; admin: string | null; state: "used" | "waiting" | "expired" } | null;
}

function finiteOrNull(n: number): number | null {
  return Number.isFinite(n) ? n : null;
}

/** Plan default monthly limit as shown in the editor ("10", "∞"). */
export function planLimitLabels(): Record<Plan, string> {
  return {
    FREE: formatLimit(PLAN_LIMITS.FREE.monthlyDemos),
    PRO: formatLimit(PLAN_LIMITS.PRO.monthlyDemos),
    TEAM: formatLimit(PLAN_LIMITS.TEAM.monthlyDemos),
  };
}

/** Real accounts: the pro pool's system user is not a player. */
const REAL_USER: Prisma.UserWhereInput = { OR: [{ email: null }, { email: { not: PRO_POOL_EMAIL } }] };

/** Rows on /admin/users, newest accounts first. */
export const ADMIN_USER_ROWS = 200;

export async function getAdminUsers(query: string): Promise<{ total: number; new7d: number; rows: AdminUserRow[] }> {
  const q = query.trim();
  const where: Prisma.UserWhereInput = q
    ? {
        AND: [
          REAL_USER,
          {
            OR: [
              { email: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
              { faceitNickname: { contains: q, mode: "insensitive" } },
              { steamId: q },
            ],
          },
        ],
      }
    : REAL_USER;
  const [total, new7d, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.count({ where: { AND: [where, { createdAt: { gte: new Date(Date.now() - 7 * DAY_MS) } }] } }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: ADMIN_USER_ROWS,
      select: {
        id: true,
        email: true,
        name: true,
        faceitNickname: true,
        steamId: true,
        plan: true,
        role: true,
        monthlyDemoLimit: true,
        createdAt: true,
        password: true,
        adminRemovedAt: true,
        helpCodes: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { createdAt: true, expiresAt: true, usedAt: true, admin: { select: { id: true, email: true, name: true, faceitNickname: true } } },
        },
        subscriptions: { where: { status: { in: [...GRANTING_STATUSES] } }, select: { id: true }, take: 1 },
      },
    }),
  ]);
  const ids = users.map((u) => u.id);
  if (ids.length === 0) return { total, new7d, rows: [] };

  const [seats, month, all] = await Promise.all([
    teamSeatsFor(ids),
    // Same rule as checkMonthlyDemoLimit: this calendar month, failed ones excluded.
    prisma.demoUpload.groupBy({
      by: ["userId"],
      where: { userId: { in: ids }, ...countedThisMonth() },
      _count: { _all: true },
    }),
    prisma.demoUpload.groupBy({
      by: ["userId", "status"],
      where: { userId: { in: ids }, deletedAt: null },
      _count: { _all: true },
    }),
  ]);
  const used = new Map(month.map((r) => [r.userId, r._count._all]));
  const totals = new Map<string, { total: number; failed: number }>();
  for (const r of all) {
    const t = totals.get(r.userId) ?? { total: 0, failed: 0 };
    t.total += r._count._all;
    if (r.status === "FAILED") t.failed += r._count._all;
    totals.set(r.userId, t);
  }

  const rows = users.map((u) => ({
    id: u.id,
    label: userLabel(u),
    email: u.email,
    faceitNickname: u.faceitNickname,
    steamLinked: Boolean(u.steamId),
    plan: u.plan,
    planFromStripe: u.subscriptions.length > 0,
    role: u.role,
    monthlyDemoLimit: u.monthlyDemoLimit,
    seatPlan: seats.get(u.id) ?? null,
    effectiveLimit: finiteOrNull(effectiveMonthlyLimit(effectivePlan(u.plan, seats.get(u.id) ?? null), u.monthlyDemoLimit)),
    usedThisMonth: used.get(u.id) ?? 0,
    totalAnalyses: totals.get(u.id)?.total ?? 0,
    failedAnalyses: totals.get(u.id)?.failed ?? 0,
    createdAt: u.createdAt.toISOString(),
    helpRefusal: u.email ? helpCodeRefusal(u) : ("no_password" as const),
    lastHelpCode: u.helpCodes[0]
      ? {
          at: u.helpCodes[0].createdAt.toISOString(),
          admin: u.helpCodes[0].admin && userLabel(u.helpCodes[0].admin),
          state: u.helpCodes[0].usedAt ? ("used" as const) : u.helpCodes[0].expiresAt > new Date() ? ("waiting" as const) : ("expired" as const),
        }
      : null,
  }));
  return { total, new7d, rows };
}
