/**
 * Regression test for S27: admin panel. Run: npm run test:admin
 *
 * 1. isAdminUser(): DB role and the dev login (development only); ADMIN_EMAILS
 *    never grants admin at runtime (it only feeds `npm run admin:grant`).
 *    Email normalization and the Steam pseudo-domain rule used by register/login.
 * 2. dailyCounts(): one row per Warsaw calendar day, DST-safe, statuses bucketed.
 * 3. percentile() / parseTimeSummary() for parse times.
 * 4. isStuck(): only in-flight analyses untouched for STUCK_AFTER_MS.
 * 5. effectiveMonthlyLimit(): the admin override wins over the plan default.
 * 6. sentryTracesSampleRate() clamps bad env values.
 * 7. Overview: issue list order / totals / growing queue / missing settings / whose fault a failure is.
 * 8. billingSummary() / paidThisMonth(): who pays, monthly income, payments received.
 * 9. serverConfig(): what is set, and that no value ever leaks.
 * 10. workerState(): up / down / unknown from the worker's Redis key.
 *
 * No database, Redis or network needed.
 */
import { DEV_ADMIN_EMAIL, isAdminUser, parseAdminEmails } from "@/lib/admin/access";
import { isSteamPseudoEmail, normalizeEmail } from "@/lib/email";
import {
  dailyCounts,
  dayKey,
  formatDuration,
  isStuck,
  parseTimeSummary,
  percentile,
  STUCK_AFTER_MS,
} from "@/lib/admin/metrics";
import { effectiveMonthlyLimit, PLAN_LIMITS } from "@/lib/limits";
import { sentryTracesSampleRate } from "@/lib/monitoring/sentry-options";
import { billingSummary, paidThisMonth, type SubscriptionRow } from "@/lib/admin/billing-summary";
import { buildIssues, dayOf, isPlayerFileError, queueGrowing, type AnalysisIssue, type IssueInput } from "@/lib/admin/issues";
import { retryBlock } from "@/lib/admin/issues";
import { serverConfig } from "@/lib/admin/server-config";
import { priceAmount } from "@/lib/billing/prices";
import { heartbeatKey, workerState } from "@/lib/monitoring/heartbeat";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

// ─── 1. Admin access ─────────────────────────────────────
const prod = { NODE_ENV: "production", ADMIN_EMAILS: " Owner@Example.com , ops@example.com,," };
check("role ADMIN is admin", isAdminUser({ role: "ADMIN", email: null }, {}));
check("plain user is not admin", !isAdminUser({ role: "USER", email: "a@b.c" }, prod));
// Unverified emails: being on ADMIN_EMAILS must not be enough (anyone can register the address).
check("ADMIN_EMAILS address alone is not admin", !isAdminUser({ role: "USER", email: "owner@example.com" }, prod));
check("ADMIN_EMAILS case variant is not admin", !isAdminUser({ role: "USER", email: "OPS@example.com" }, prod));
check("ADMIN_EMAILS parses trimmed + lowercase", parseAdminEmails(prod.ADMIN_EMAILS).join() === "owner@example.com,ops@example.com");
check("no email, no admin", !isAdminUser({ role: "USER", email: null }, prod));
check("null user is not admin", !isAdminUser(null, prod));
check("dev login is admin in development", isAdminUser({ role: "USER", email: DEV_ADMIN_EMAIL }, { NODE_ENV: "development" }));
check("dev login is NOT admin in production", !isAdminUser({ role: "USER", email: DEV_ADMIN_EMAIL }, { NODE_ENV: "production" }));
check("dev login case variant is not admin", !isAdminUser({ role: "USER", email: "Dev@cs2analyst.local" }, { NODE_ENV: "development" }));
check("normalizeEmail trims + lowercases", normalizeEmail("  Admin@Site.COM ") === "admin@site.com");
check("Steam pseudo email is reserved", isSteamPseudoEmail("76561198000000000@SteamCommunity.com"));
check("Steam subdomain is reserved", isSteamPseudoEmail("x@foo.steamcommunity.com"));
check("lookalike domain is not reserved", !isSteamPseudoEmail("x@notsteamcommunity.com"));
check("empty ADMIN_EMAILS parses to []", parseAdminEmails("") .length === 0 && parseAdminEmails(undefined).length === 0);

// ─── 2. Daily counts ─────────────────────────────────────
const now = new Date("2026-10-12T10:00:00Z"); // 12:00 in Warsaw
const rows = dailyCounts(
  [
    { createdAt: new Date("2026-10-12T08:00:00Z"), status: "COMPLETED" },
    { createdAt: new Date("2026-10-12T09:00:00Z"), status: "FAILED" },
    { createdAt: new Date("2026-10-12T09:30:00Z"), status: "PARSING" },
    // 23:30 UTC on the 11th is 01:30 on the 12th in Warsaw (CEST, UTC+2)
    { createdAt: new Date("2026-10-11T23:30:00Z"), status: "COMPLETED" },
    { createdAt: new Date("2026-10-11T12:00:00Z"), status: "QUEUED" },
    { createdAt: new Date("2026-08-01T12:00:00Z"), status: "COMPLETED" }, // out of range
  ],
  30,
  now
);
const today = rows[rows.length - 1];
const yesterday = rows[rows.length - 2];
check("30 rows", rows.length === 30);
check("last row is today", today.day === "2026-10-12");
check("first row is 29 days back", rows[0].day === "2026-09-13");
check("today: 2 completed (incl. Warsaw-midnight one)", today.completed === 2);
check("today: 1 failed, 1 pending", today.failed === 1 && today.pending === 1);
check("yesterday: 1 pending", yesterday.pending === 1 && yesterday.completed === 0);
check("out-of-range upload ignored", rows.reduce((s, r) => s + r.completed + r.failed + r.pending, 0) === 5);
// Spring-forward day (2027-03-28 has 23h in Warsaw) must not be skipped.
const dst = dailyCounts([], 3, new Date("2027-03-29T00:30:00+02:00"));
check("DST: no skipped day", dst.map((r) => r.day).join() === "2027-03-27,2027-03-28,2027-03-29");
const unique = new Set(rows.map((r) => r.day));
check("no duplicate days", unique.size === rows.length);
check("dayKey uses Warsaw time", dayKey(new Date("2026-10-11T22:30:00Z")) === "2026-10-12");

// ─── 3. Parse times ──────────────────────────────────────
check("percentile empty → null", percentile([], 50) === null);
check("p50 of 1..10 is 5", percentile([10, 1, 2, 3, 4, 5, 6, 7, 8, 9], 50) === 5);
check("p95 of 1..20 is 19", percentile(Array.from({ length: 20 }, (_, i) => i + 1), 95) === 19);
check("p100 is max", percentile([3, 9, 1], 100) === 9);
const summary = parseTimeSummary([30_000, 40_000, 50_000, Number.NaN, -5]);
check("summary skips invalid values", summary.count === 3);
check("summary avg", summary.avgMs === 40_000);
check("summary p50 / max", summary.p50Ms === 40_000 && summary.maxMs === 50_000);
check("empty summary", parseTimeSummary([]).avgMs === null);
check("formatDuration short", formatDuration(1_234) === "1,2 s");
check("formatDuration seconds", formatDuration(48_000) === "48 s");
check("formatDuration minutes", formatDuration(125_000) === "2 min 05 s");
check("formatDuration null", formatDuration(null) === "—");

// ─── 4. Stuck analyses ───────────────────────────────────
const old = new Date(now.getTime() - STUCK_AFTER_MS - 1000);
const fresh = new Date(now.getTime() - 60_000);
check("old PARSING is stuck", isStuck({ status: "PARSING", updatedAt: old }, now));
check("old QUEUED is stuck", isStuck({ status: "QUEUED", updatedAt: old }, now));
check("old DOWNLOADING is stuck", isStuck({ status: "DOWNLOADING", updatedAt: old }, now));
check("fresh PARSING is not stuck", !isStuck({ status: "PARSING", updatedAt: fresh }, now));
check("old FAILED is not stuck", !isStuck({ status: "FAILED", updatedAt: old }, now));
check("old COMPLETED is not stuck", !isStuck({ status: "COMPLETED", updatedAt: old }, now));

// ─── 5. Limit override ───────────────────────────────────
check("no override → plan default", effectiveMonthlyLimit("FREE", null) === PLAN_LIMITS.FREE.monthlyDemos);
check("override wins", effectiveMonthlyLimit("FREE", 42) === 42);
check("override 0 blocks uploads", effectiveMonthlyLimit("PRO", 0) === 0);
check("override caps unlimited TEAM", effectiveMonthlyLimit("TEAM", 5) === 5);
check("TEAM default unlimited", !Number.isFinite(effectiveMonthlyLimit("TEAM", null)));

// ─── 6. Sentry sample rate ───────────────────────────────
check("default sample rate", sentryTracesSampleRate(undefined) === 0.1);
check("valid sample rate", sentryTracesSampleRate("0.5") === 0.5);
check("clamped above 1", sentryTracesSampleRate("7") === 1);
check("garbage falls back", sentryTracesSampleRate("abc") === 0.1);

// ─── 7. Issues ───────────────────────────────────────────
const DAY = 86_400_000;
const none = { rows: [], total: 0, oldest: null };
const quiet: IssueInput = { redisOk: true, deadWorkers: [], required: [], queue: null, failed: none, stuck: none, overdue: none };
const analysis = (id: string, at: Date): AnalysisIssue => ({ id, fileName: `${id}.dem`, user: "a@b.c", at, retryable: true, fromFaceit: false, error: null });
const calm = buildIssues(quiet);
check("nothing wrong → no issues", calm.total === 0 && calm.issues.length === 0 && calm.since === null);
const monthAgo = new Date(now.getTime() - 30 * DAY);
const busy = buildIssues({
  redisOk: true,
  deadWorkers: ["demo-parse"],
  required: serverConfig({ NEXTAUTH_URL: "https://x", NEXTAUTH_SECRET: "x" }, true).required,
  queue: { waiting: 9, added: 12, finished: 3 },
  failed: { rows: [analysis("f1", fresh)], total: 8, oldest: old },
  stuck: { rows: [analysis("s1", old)], total: 1, oldest: old },
  overdue: { rows: [{ id: "o1", plan: "PRO", cents: 600, user: "a@b.c", at: monthAgo }], total: 1, oldest: monthAgo },
});
check(
  "issues: system first, then failed, stuck, payments",
  busy.issues.map((i) => i.kind).join() === "worker,queue,failed,stuck,overdue"
);
check("total counts rows that are not listed", busy.total === 12);
const dated = buildIssues({
  ...quiet,
  failed: { rows: [analysis("f1", fresh)], total: 1, oldest: fresh },
  overdue: { rows: [], total: 1, oldest: monthAgo },
});
check("since = the oldest of all groups", dated.since?.getTime() === monthAgo.getTime());
check("since is unknown while a dead worker is listed", busy.since === null);
const faceitDown = { ok: true, workers: { "demo-parse": "up", "faceit-demo-download": "down" } } as const;
check("a stored demo can be retried without the FACEIT worker", retryBlock(faceitDown, { fromFaceit: false }) === null);
check("a FACEIT download waits for its worker", retryBlock(faceitDown, { fromFaceit: true }) === "worker");
const redisDown = buildIssues({ ...quiet, redisOk: false });
check("Redis down is one undated issue", redisDown.issues[0].kind === "redis" && redisDown.total === 1 && redisDown.since === null);
const unset = buildIssues({ ...quiet, redisOk: false, required: serverConfig({ NEXTAUTH_URL: "https://x" }, false).required });
check(
  "a missing required setting is an issue; Redis is not listed twice",
  unset.issues.map((i) => (i.kind === "setting" ? i.setting.key : i.kind)).join() === "redis,secret" && unset.total === 2
);
check("queue grows: more in than out, with a line", queueGrowing({ waiting: 5, added: 6, finished: 5 }));
check("a short line is ordinary traffic", !queueGrowing({ waiting: 4, added: 40, finished: 0 }));
check("a line that drains is not growing", !queueGrowing({ waiting: 30, added: 5, finished: 5 }));
check("today", dayOf(new Date("2026-10-11T22:30:00Z"), now) === "today"); // 00:30 in Warsaw
check("yesterday", dayOf(new Date("2026-10-11T21:30:00Z"), now) === "yesterday");
check("earlier", dayOf(monthAgo, now) === "earlier");
for (const [error, playersFile] of [
  ["Demo file is corrupt or not a CS2 demo", true],
  ["This file is not a CS2 demo", true],
  ["This is a CS:GO demo. Only CS2 demos can be analysed.", true],
  ["The demo is larger than 700 MB", true],
  ["The replay is no longer available on Valve's servers", true],
  ["Demo file is missing", false],
  ["job stalled more than allowable limit", false],
  ["Demo not found (404) for https://x", false],
  ["Demo download failed: 500 Internal", false],
  [null, false],
] as const) {
  check(`"${error}" is ${playersFile ? "the player's file" : "for the admin"}`, isPlayerFileError(error) === playersFile);
}

// ─── 8. Subscriptions ────────────────────────────────────
const sub = (o: Partial<SubscriptionRow>): SubscriptionRow => ({
  plan: "PRO",
  interval: "month",
  status: "active",
  cancelAtPeriodEnd: false,
  currentPeriodEnd: new Date(now.getTime() + 10 * DAY),
  createdAt: new Date(now.getTime() - 90 * DAY),
  ...o,
});
const bill = billingSummary(
  [
    sub({}),
    sub({ createdAt: new Date(now.getTime() - DAY) }),
    sub({ interval: "year" }),
    sub({ plan: "TEAM", cancelAtPeriodEnd: true }),
    sub({ plan: "TEAM", status: "past_due" }),
    sub({ plan: "TEAM", cancelAtPeriodEnd: true, currentPeriodEnd: new Date(now.getTime() + 60 * DAY) }),
    sub({ status: "canceled" }),
    sub({ plan: "FREE" }),
  ],
  now
);
check("paying excludes overdue, cancelled and free", bill.paying === 5 && bill.overdue === 1);
check("by plan includes the overdue one", bill.byPlan.PRO === 3 && bill.byPlan.TEAM === 3);
check("new in 30 days", bill.new30d === 1);
check("ending within 30 days only", bill.ending30d === 1);
check(
  "monthly income: list prices, a year spread over 12 months, no overdue",
  bill.monthlyCents ===
    Math.round(2 * priceAmount("PRO", "month") + priceAmount("PRO", "year") / 12 + 2 * priceAmount("TEAM", "month"))
);
check("income lines: Team first, with counts", bill.lines.map((l) => `${l.plan}:${l.interval}:${l.count}`).join() === "TEAM:month:2,PRO:month:2,PRO:year:1");
check("no subscriptions → zeros", billingSummary([], now).monthlyCents === 0);
const paid = paidThisMonth(
  [
    { created: new Date("2026-10-01T00:00:00Z"), amountPaid: 600, currency: "usd" },
    { created: new Date("2026-09-30T22:30:00Z"), amountPaid: 100, currency: "USD" }, // 1 Oct in Warsaw
    { created: new Date("2026-09-30T21:30:00Z"), amountPaid: 5000, currency: "usd" }, // still September
    { created: new Date("2026-10-02T00:00:00Z"), amountPaid: 0, currency: "usd" },
    { created: new Date("2026-10-02T00:00:00Z"), amountPaid: 250, currency: "eur" },
  ],
  now
);
check("payments of this Warsaw month, per currency", JSON.stringify(paid) === JSON.stringify([{ currency: "usd", cents: 700 }, { currency: "eur", cents: 250 }]));

// ─── 9. Server settings ──────────────────────────────────
const SECRET = "s3cr3t-value";
const env = {
  NEXTAUTH_URL: "https://x",
  NEXTAUTH_SECRET: SECRET,
  STRIPE_SECRET_KEY: `sk_test_${SECRET}`,
  FACEIT_CLIENT_ID: SECRET,
  STEAM_API_KEY: "  ",
  SENTRY_DSN: SECRET,
};
const conf = serverConfig(env, true);
const isOn = (key: string, c = conf) => [...c.required, ...c.optional].find((x) => x.key === key)?.on;
check("10 optional settings", conf.optional.length === 10);
check("required all fine", conf.required.every((x) => x.on) && conf.storage === "disk");
check("Redis down shows", isOn("redis", serverConfig(env, false)) === false);
check("no secret shows", isOn("secret", serverConfig({}, true)) === false && isOn("address", serverConfig({}, true)) === false);
check("set keys are on", isOn("stripe") === true && isOn("sentry") === true);
check("blank and half-set ones are off", isOn("steam") === false && isOn("faceitLogin") === false);
check("a live Stripe key is off until allowed", isOn("stripe", serverConfig({ STRIPE_SECRET_KEY: "sk_live_x" }, true)) === false);
check("…and on with STRIPE_ALLOW_LIVE", isOn("stripe", serverConfig({ STRIPE_SECRET_KEY: "sk_live_x", STRIPE_ALLOW_LIVE: "1" }, true)) === true);
check("R2 storage", serverConfig({ R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c", R2_BUCKET: "d" }, true).storage === "r2");
check("contact: an address or nothing", isOn("contact") === false && isOn("contact", serverConfig({ CONTACT_EMAIL: "nie adres" }, true)) === false && isOn("contact", serverConfig({ CONTACT_EMAIL: " pomoc@example.com " }, true)) === true);
check("no value leaks", !JSON.stringify(conf).includes(SECRET));

// ─── 10. Worker heartbeat ────────────────────────────────
check("a beat = up", workerState("1765000000000") === "up");
check("an expired key = down", workerState(null) === "down");
check("no answer from Redis = unknown", workerState(undefined) === "unknown");
check("one key per worker", heartbeatKey("demo-parse") !== heartbeatKey("faceit-demo-download"));

// ─── Report ──────────────────────────────────────────────
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed > 0) process.exit(1);
