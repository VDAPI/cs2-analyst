/**
 * What the admin has to look at, in one list: dead queue or worker, a missing
 * required setting, failed and stuck analyses, payments that did not go through. Pure, so
 * `npm run test:admin` covers it without a database.
 */
import type { QueueStats } from "./queue-stats";
import type { PaidPlan } from "@/lib/billing/prices";
import type { WorkerName } from "@/lib/monitoring/heartbeat";
import { failureReason, needsNewFile } from "@/lib/uploads/failure";
import { dayKey } from "./metrics";
import type { RequiredSetting, Setting } from "./server-config";

/** Failures older than this stay on /admin/analyses but no longer count as something to do. */
export const FAILED_ISSUE_DAYS = 7;

/** Fewer waiting analyses than this is ordinary traffic, whatever the trend. */
export const QUEUE_GROWING_MIN = 5;

export interface QueueTrend {
  waiting: number;
  /** Analyses added / finished (either way) in the last hour. */
  added: number;
  finished: number;
}

/** More came in during the last hour than got done, and a line has formed. */
export function queueGrowing(q: QueueTrend): boolean {
  return q.waiting >= QUEUE_GROWING_MIN && q.added > q.finished;
}

export interface AnalysisIssue {
  id: string;
  fileName: string;
  user: string;
  /** Last change: when it failed, or since when it has been standing. */
  at: Date;
  retryable: boolean;
  /** Retrying downloads the demo from FACEIT first, which is another worker's job. */
  fromFaceit: boolean;
  error: string | null;
}

export interface OverdueIssue {
  id: string;
  plan: PaidPlan;
  cents: number;
  user: string;
  at: Date;
}

export type AdminIssue =
  | { kind: "redis" }
  | { kind: "worker"; worker: WorkerName }
  | { kind: "setting"; setting: Setting<RequiredSetting> }
  | ({ kind: "queue" } & QueueTrend)
  | ({ kind: "failed" | "stuck" } & AnalysisIssue)
  | ({ kind: "overdue" } & OverdueIssue);

export interface IssueInput {
  redisOk: boolean;
  /** Workers that should run here and gave no sign of life. */
  deadWorkers: WorkerName[];
  required: Setting<RequiredSetting>[];
  queue: QueueTrend | null;
  failed: IssueGroup<AnalysisIssue>;
  stuck: IssueGroup<AnalysisIssue>;
  overdue: IssueGroup<OverdueIssue>;
}

/** The rows to list, plus the size and the oldest one of the whole group. */
export interface IssueGroup<T> {
  rows: T[];
  total: number;
  oldest: Date | null;
}

export interface IssueList {
  issues: AdminIssue[];
  total: number;
  /** When the oldest one appeared; null with a dead worker or the like, since nobody knows when that began. */
  since: Date | null;
}

/** Most urgent first: what stops every analysis, then single analyses, then payments. */
export function buildIssues(input: IssueInput): IssueList {
  const system: AdminIssue[] = [];
  if (!input.redisOk) system.push({ kind: "redis" });
  for (const worker of input.deadWorkers) system.push({ kind: "worker", worker });
  for (const setting of input.required) {
    // Redis has its own row, from the live check.
    if (!setting.on && setting.key !== "redis") system.push({ kind: "setting", setting });
  }
  if (input.queue && queueGrowing(input.queue)) system.push({ kind: "queue", ...input.queue });
  const groups = [input.failed, input.stuck, input.overdue];
  const dates = groups.flatMap((g) => (g.oldest ? [g.oldest.getTime()] : []));
  return {
    issues: [
      ...system,
      ...input.failed.rows.map((r) => ({ kind: "failed" as const, ...r })),
      ...input.stuck.rows.map((r) => ({ kind: "stuck" as const, ...r })),
      ...input.overdue.rows.map((r) => ({ kind: "overdue" as const, ...r })),
    ],
    total: system.length + groups.reduce((sum, g) => sum + g.total, 0),
    since: dates.length && system.length === 0 ? new Date(Math.min(...dates)) : null,
  };
}

/** Which calendar day (Warsaw) an instant falls on, seen from now. */
export function dayOf(at: Date, now: Date): "today" | "yesterday" | "earlier" {
  const days = (Date.parse(dayKey(now)) - Date.parse(dayKey(at))) / 86_400_000;
  return days <= 0 ? "today" : days === 1 ? "yesterday" : "earlier";
}

/**
 * The player's own file is the problem: only a different file helps, and the
 * player has already been told so. Nothing for the admin to do. A demo missing
 * from our storage is not one of these: that is our loss.
 */
export function isPlayerFileError(error: string | null): boolean {
  const reason = failureReason(error);
  return needsNewFile(reason) && reason !== "missing";
}

/** What a retried analysis would wait for: without it "Retry" hides the problem for half an hour. */
export type RetryBlock = "redis" | "worker" | null;
export function retryBlock(queue: Pick<QueueStats, "ok" | "workers">, row: { fromFaceit: boolean }): RetryBlock {
  if (!queue.ok) return "redis";
  const needs: WorkerName[] = row.fromFaceit ? ["demo-parse", "faceit-demo-download"] : ["demo-parse"];
  return needs.some((w) => queue.workers[w] === "down") ? "worker" : null;
}
