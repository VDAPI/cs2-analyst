/**
 * What the admin has to look at, in one list: dead queue or worker, failed and
 * stuck analyses, payments that did not go through. Pure, so
 * `npm run test:admin` covers it without a database.
 */
import type { PaidPlan } from "@/lib/billing/prices";
import type { WorkerName } from "@/lib/monitoring/heartbeat";
import { dayKey } from "./metrics";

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
  | ({ kind: "queue" } & QueueTrend)
  | ({ kind: "failed" | "stuck" } & AnalysisIssue)
  | ({ kind: "overdue" } & OverdueIssue);

export interface IssueInput {
  redisOk: boolean;
  /** Workers that should run here and gave no sign of life. */
  deadWorkers: WorkerName[];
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
  /** When the oldest dated one appeared; null when nothing is dated. */
  since: Date | null;
}

/** Most urgent first: what stops every analysis, then single analyses, then payments. */
export function buildIssues(input: IssueInput): IssueList {
  const system: AdminIssue[] = [];
  if (!input.redisOk) system.push({ kind: "redis" });
  for (const worker of input.deadWorkers) system.push({ kind: "worker", worker });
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
    since: dates.length ? new Date(Math.min(...dates)) : null,
  };
}

/** Which calendar day (Warsaw) an instant falls on, seen from now. */
export function dayOf(at: Date, now: Date): "today" | "yesterday" | "earlier" {
  const days = (Date.parse(dayKey(now)) - Date.parse(dayKey(at))) / 86_400_000;
  return days <= 0 ? "today" : days === 1 ? "yesterday" : "earlier";
}

export type FailureReason = "damaged" | "csgo" | "fileGone" | "replayGone" | "interrupted" | "notReady" | "download";

const REASONS: [FailureReason, RegExp][] = [
  ["csgo", /CS:GO demo|Source1/i],
  ["damaged", /corrupt|not a CS2 demo|OutOfBytes|EndsEarly|Malformed/i],
  ["replayGone", /replay is no longer available/i],
  ["fileGone", /file is missing|ENOENT|R2 is not configured/i],
  ["interrupted", /stalled|terminated|SIG(KILL|TERM)/i],
  ["notReady", /not ready|not found \(404\)|not yet available|no download_url/i],
  ["download", /download failed/i],
];

/** A known failure behind a stored (English) error, or null: then the error itself is shown. */
export function failureReason(error: string | null): FailureReason | null {
  return REASONS.find(([, re]) => re.test(error ?? ""))?.[0] ?? null;
}
