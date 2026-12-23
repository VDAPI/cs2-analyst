/**
 * Regression test for S7: demo storage, deletion rule, plan limits, FACEIT
 * history filters. Run: npm run test:library
 *
 * 1. signS3Request() reproduces the AWS SigV4 documentation example
 *    ("GET Object" with a Range header), so R2 requests are signed right.
 * 2. shouldDeleteDemo() — a .dem is never deleted before its replay data is
 *    stored, never when the player chose "keep demo", never with
 *    DEMO_RETENTION=keep.
 * 3. parseDemoLocation() / deleteStoredDemo() for local and R2 fileUrls.
 * 4. allowedBatch(), filterHistory(), userResult(), demoState().
 * 5. The /matches list: address, order of uploads in progress, when "retry"
 *    has something to run, whose ace is shown, readable failure reasons.
 *
 * No database, demo file or network needed.
 */
import { mkdtemp, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getR2Config, objectTarget, signS3Request } from "@/lib/storage/r2";
import { deleteStoredDemo, parseDemoLocation, shouldDeleteDemo } from "@/lib/storage/demo-store";
import {
  allowedBatch,
  effectiveMonthlyLimit,
  formatLimit,
  keepDemoSlotsLeft,
  limitReachedMessage,
  PLAN_LIMITS,
  startOfMonthUTC,
  type PlanUsage,
} from "@/lib/limits";
import { filterHistory, historyMaps } from "@/lib/faceit/filters";
import { userResult } from "@/lib/faceit/sync";
import { canRetry, demoState, pickAce, queueStage, sortQueue, type QueueItem } from "@/lib/library";
import { matchesHref, matchesParams, rowDate, uploadErrorKey } from "@/components/match-list/format";
import type { FaceitMatchDetail } from "@/lib/faceit/types";
import { dateFromFileName, faceitIdFromFileName, pickMatchDate, playedAtHint } from "@/lib/parsers/match-date";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

function matchDates() {
  const uploadedAt = new Date("2026-12-20T10:00:00Z");
  const iso = (d: Date | null) => d?.toISOString() ?? null;
  check("GOTV file name gives the match time", iso(dateFromFileName("auto0-20261215-201500-1234-de_mirage-CS2.dem")) === "2026-12-15T20:15:00.000Z");
  check("MatchZy file name gives the match time", iso(dateFromFileName("2026-12-15_20-15-07_2_de_nuke_a_vs_b.dem")) === "2026-12-15T20:15:07.000Z");
  check("bare date in a file name reads as noon", iso(dateFromFileName("navi-vs-faze-2026-12-14-inferno.dem")) === "2026-12-14T12:00:00.000Z");
  check("ids and impossible dates are not dates",
    ["1-20240115-1111-2222-3333-444455556666-1-1.dem", "match730_003712345678901234567_0123456789_271.dem", "472514809.dem", "x-2026-02-31.dem", "a20240115b.dem"]
      .every((n) => dateFromFileName(n) === null));
  check("FACEIT id from a demo's name", faceitIdFromFileName("1-20240115-1111-2222-3333-444455556666-1-1.dem") === "1-20240115-1111-2222-3333-444455556666");
  const day = (d: string) => new Date(`${d}T00:00:00Z`);
  const pick = (o: Partial<Parameters<typeof pickMatchDate>[0]>) => pickMatchDate({ fileName: "demo.dem", uploadedAt, ...o });
  check("FACEIT date beats the file's", pick({ faceitDate: day("2026-12-01"), playedAt: day("2026-12-02") }).getTime() === day("2026-12-01").getTime());
  check("file name beats the file time", iso(pick({ fileName: "2026-12-03.dem", playedAt: day("2026-12-05") })) === "2026-12-03T12:00:00.000Z");
  check("no source at all: the upload time", pick({}).getTime() === uploadedAt.getTime());
  check("a date after the upload or before CS2 is ignored", pick({ playedAt: day("2027-01-05") }).getTime() === uploadedAt.getTime() && pick({ playedAt: day("2019-01-05") }).getTime() === uploadedAt.getTime());
  check("fileDate field: number in, junk out", playedAtHint(String(day("2026-12-02").getTime()), uploadedAt)?.getTime() === day("2026-12-02").getTime() &&
    ["", "abc", "0", null, NaN, "1e99"].every((v) => playedAtHint(v, uploadedAt) === null));
}

async function main() {
  matchDates();
  // ─── 1. SigV4 against the AWS docs example ─────────────
  const headers = signS3Request({
    method: "GET",
    host: "examplebucket.s3.amazonaws.com",
    path: "/test.txt",
    region: "us-east-1",
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    headers: { range: "bytes=0-9" },
    payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    date: new Date("2013-05-24T00:00:00Z"),
  });
  check(
    "SigV4 signature matches the AWS documentation example",
    headers.authorization ===
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
  );
  check("SigV4 sets x-amz-date", headers["x-amz-date"] === "20130524T000000Z");
  check("SigV4 leaves Host to fetch", !("host" in headers));

  // S20: the same client talks to MinIO (or any S3-compatible store) via R2_ENDPOINT.
  const creds = { R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET: "demos-bucket" };
  const r2Cfg = getR2Config({ ...creds, R2_ACCOUNT_ID: "acc" });
  check(
    "R2 account id → Cloudflare endpoint, region auto",
    r2Cfg?.endpoint === "https://acc.r2.cloudflarestorage.com" && r2Cfg.region === "auto"
  );
  const minio = getR2Config({ ...creds, R2_ENDPOINT: "http://minio:9000/", R2_REGION: "us-east-1" });
  check("R2_ENDPOINT works without an account id", minio?.endpoint === "http://minio:9000" && minio.region === "us-east-1");
  const minioTarget = minio && objectTarget(minio, "demos/a b.dem");
  check(
    "custom endpoint: path-style URL, port kept in the signed host",
    minioTarget?.url === "http://minio:9000/demos-bucket/demos/a%20b.dem" && minioTarget.host === "minio:9000"
  );
  check(
    "R2 target unchanged",
    r2Cfg !== null && objectTarget(r2Cfg, "demos/x.dem").url === "https://acc.r2.cloudflarestorage.com/demos-bucket/demos/x.dem"
  );
  check("no store without credentials", getR2Config({ R2_ENDPOINT: "http://minio:9000" }) === null);

  // ─── 2. Deletion rule ──────────────────────────────────
  check(
    "demo deleted after analysis by default",
    shouldDeleteDemo({ replayStored: true, keepDemo: false, retention: "delete" })
  );
  check(
    "demo kept when replay data failed to store",
    !shouldDeleteDemo({ replayStored: false, keepDemo: false, retention: "delete" })
  );
  check(
    "demo kept with \"keep demo\"",
    !shouldDeleteDemo({ replayStored: true, keepDemo: true, retention: "delete" })
  );
  check(
    "demo kept with DEMO_RETENTION=keep",
    !shouldDeleteDemo({ replayStored: true, keepDemo: false, retention: "keep" })
  );

  // ─── 3. Demo locations ─────────────────────────────────
  const r2 = parseDemoLocation("r2://demos/abc.dem");
  check("r2:// fileUrl parses to an R2 key", r2.kind === "r2" && r2.key === "demos/abc.dem");
  const win = parseDemoLocation("C:\\data\\demos\\abc.dem");
  check("Windows path gets forward slashes", win.kind === "local" && win.path === "C:/data/demos/abc.dem");
  check("empty fileUrl means no demo", parseDemoLocation("").kind === "none");

  const dir = await mkdtemp(join(tmpdir(), "cs2-library-test-"));
  const file = join(dir, "x.dem");
  await writeFile(file, "demo");
  await deleteStoredDemo(file);
  check("deleteStoredDemo removes a local file", !(await access(file).then(() => true, () => false)));
  let threw = false;
  await deleteStoredDemo(file).catch(() => (threw = true));
  check("deleting an already missing file is not an error", !threw);

  // ─── 4. Limits, filters, results ───────────────────────
  check("batch capped by what's left this month", allowedBatch(5, 3, 5) === 3);
  check("batch capped by plan batch size", allowedBatch(9, 100, 5) === 5);
  check("nothing left means nothing queued", allowedBatch(5, 0, 5) === 0);
  check("unlimited plan still capped by batch", allowedBatch(80, Infinity, 50) === 50);
  check("free plan picks 5 at once", PLAN_LIMITS.FREE.batchSize === 5);
  check("negative wanted/remaining never queue a negative count", allowedBatch(-2, 5, 5) === 0 && allowedBatch(3, -1, 5) === 0);
  check("plans grow FREE < PRO < TEAM", (["monthlyDemos", "keptDemos", "batchSize", "uploadFiles"] as const).every(
    (k) => PLAN_LIMITS.FREE[k] < PLAN_LIMITS.PRO[k] && PLAN_LIMITS.PRO[k] < PLAN_LIMITS.TEAM[k]
  ));
  check("negative admin override is ignored", effectiveMonthlyLimit("PRO", -1) === PLAN_LIMITS.PRO.monthlyDemos);
  check(
    "month starts at 00:00 UTC on the 1st",
    startOfMonthUTC(new Date("2026-10-31T23:59:59Z")).toISOString() === "2026-10-01T00:00:00.000Z" &&
      startOfMonthUTC(new Date("2027-01-01T00:00:00Z")).toISOString() === "2027-01-01T00:00:00.000Z"
  );
  const usage = (kept: number): PlanUsage => ({
    allowed: true, used: 0, limit: 10, remaining: 10, plan: "FREE", limits: PLAN_LIMITS.FREE, keptDemos: kept,
  });
  check("keep-demo slots left", keepDemoSlotsLeft(usage(1)) === PLAN_LIMITS.FREE.keptDemos - 1);
  check("keep-demo slots never negative (plan downgraded)", keepDemoSlotsLeft(usage(PLAN_LIMITS.FREE.keptDemos + 4)) === 0);
  check("unlimited shows ∞, numbers as is", formatLimit(Infinity) === "∞" && formatLimit(10) === "10");
  check(
    "limit message names used/limit and plan",
    limitReachedMessage({ allowed: false, used: 10, limit: 10, remaining: 0, plan: "FREE" }).includes("10/10 on FREE")
  );

  const now = new Date("2026-10-12T12:00:00Z");
  const history = [
    { id: "a", map: "de_mirage", date: "2026-10-11T12:00:00Z", result: "WIN" as const },
    { id: "b", map: "de_mirage", date: "2026-09-01T12:00:00Z", result: "LOSS" as const },
    { id: "c", map: "de_nuke", date: "2026-10-05T12:00:00Z", result: null },
  ];
  const ids = (f: Parameters<typeof filterHistory>[1]) =>
    filterHistory(history, f, now).map((m) => m.id).join(",");
  check("no filter keeps everything", ids({ map: "all", result: "all", period: "all" }) === "a,b,c");
  check("map filter", ids({ map: "de_mirage", result: "all", period: "all" }) === "a,b");
  check("result filter skips unknown results", ids({ map: "all", result: "LOSS", period: "all" }) === "b");
  check("period filter", ids({ map: "all", result: "all", period: "30" }) === "a,c");
  check("maps listed most played first", historyMaps(history).join(",") === "de_mirage,de_nuke");

  const details = {
    results: { winner: "faction2", score: { faction1: 9, faction2: 13 } },
    teams: {
      faction1: { roster: [{ player_id: "me" }] },
      faction2: { roster: [{ player_id: "them" }] },
    },
  } as unknown as FaceitMatchDetail;
  check("user on the losing faction gets LOSS", userResult(details, "me") === "LOSS");
  check("user on the winning faction gets WIN", userResult(details, "them") === "WIN");
  check("user missing from both rosters gets no result", userResult(details, "nobody") === null);

  check("deleted demo state", demoState({ demoDeletedAt: new Date(), keepDemo: true, status: "COMPLETED" }) === "deleted");
  check("kept demo state", demoState({ demoDeletedAt: null, keepDemo: true, status: "COMPLETED" }) === "kept");
  check("DOWNLOADING maps to the downloading stage", queueStage("DOWNLOADING") === "downloading");

  // ─── 5. The /matches list ──────────────────────────────
  check("plain list has a plain address", matchesHref({}) === "/matches" && matchesHref({ page: 1 }) === "/matches");
  check("map and page live in the address", matchesHref({ map: "de_nuke", page: 3 }) === "/matches?map=de_nuke&page=3");
  const parsed = matchesParams({ map: "de_nuke", page: "3" });
  check("address reads back", parsed.map === "de_nuke" && parsed.page === 3);
  check(
    "a broken address falls back to the first page of everything",
    ["0", "-2", "1.5", "abc", "1e99", undefined, ["2", "3"]].every((page) => matchesParams({ page }).page === 1) &&
      matchesParams({ map: "x&page=2" }).map === undefined &&
      matchesParams({ map: ["de_nuke", "de_mirage"] }).map === undefined
  );
  const order = sortQueue<Pick<QueueItem, "stage" | "createdAt"> & { id: string }>([
    { id: "failed-old", stage: "failed", createdAt: "2026-10-01" },
    { id: "queued-2nd", stage: "queued", createdAt: "2026-10-04" },
    { id: "failed-new", stage: "failed", createdAt: "2026-10-05" },
    { id: "parsing", stage: "parsing", createdAt: "2026-10-03" },
    { id: "queued-1st", stage: "queued", createdAt: "2026-10-02" },
    { id: "downloading", stage: "downloading", createdAt: "2026-10-06" },
  ]).map((i) => i.id);
  check(
    "running first, queue in its order, failures last",
    order.join(",") === "parsing,downloading,queued-1st,queued-2nd,failed-new,failed-old"
  );
  const gone = { fileUrl: "", demoDeletedAt: null, faceitMatchId: null, steamMatch: null };
  check("retry: the stored demo is parsed again", canRetry({ ...gone, fileUrl: "data/x.dem" }, false));
  check("retry: not once the demo is deleted", !canRetry({ ...gone, fileUrl: "data/x.dem", demoDeletedAt: now }, true));
  check("retry: FACEIT only with the Downloads API", canRetry({ ...gone, faceitMatchId: "1-a" }, true) && !canRetry({ ...gone, faceitMatchId: "1-a" }, false));
  check("retry: Premier only with a replay link", canRetry({ ...gone, steamMatch: { demoUrl: "http://x" } }, false) && !canRetry({ ...gone, steamMatch: { demoUrl: null } }, false));
  const aces = [
    { attackerSteamId: "me", name: "ja", round: 9 },
    { attackerSteamId: "x", name: "ktoś", round: 4 },
  ];
  check("own ace comes before an earlier one of someone else", pickAce(aces, "me")?.own === true && pickAce(aces, "me")?.round === 9);
  check("without an own ace the first one, with its player", pickAce(aces, null)?.name === "ktoś" && pickAce([], "me") === null);
  check(
    "worker errors read as short reasons, unknown ones stay as they are",
    uploadErrorKey("Demo file is corrupt or not a CS2 demo") === "matchList.errNotCs2" &&
      uploadErrorKey("This is a CS:GO demo. Only CS2 demos can be analysed.") === "matchList.errCsgo" &&
      uploadErrorKey("The replay is no longer available on Valve's servers") === "matchList.errGone" &&
      uploadErrorKey("Demo not ready on FACEIT yet, retrying") === "matchList.errNotReady" &&
      uploadErrorKey("Demo download failed: 500 Internal") === "matchList.errDownload" &&
      uploadErrorKey("Something else") === null
  );
  check(
    "the year shows only on matches from another year",
    rowDate("2026-10-01T19:00:00Z", "pl", now) === "1 paź" && rowDate("2025-10-01T19:00:00Z", "pl", now) === "1 paź 2025"
  );
}

main().then(() => {
  console.log();
  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
    if (!ok) failed++;
  }
  console.log(`\n${checks.length - failed}/${checks.length} passed`);
  process.exit(failed > 0 ? 1 : 0);
});
