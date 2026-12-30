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
import { mkdtemp, readdir, readFile, utimes, writeFile, access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { gzipSync, zstdCompressSync } from "node:zlib";
import { receiveDemo, sweepPartialUploads, UploadError } from "@/lib/uploads/receive-demo";
import { demoPacking, unpackedName } from "@/lib/uploads/packing";
import { hostname, tmpdir } from "node:os";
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
import { canRetry, demoState, pickAce, queueForecast, queueStage, sortQueue, type QueueItem } from "@/lib/library";
import { matchesHref, matchesParams, rowDate, waitParts } from "@/components/match-list/format";
import { failureReason, isTransient, needsNewFile } from "@/lib/uploads/failure";
import { claimAnalysis, deadJobs, type AliveStore } from "@/lib/uploads/queue-watch";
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
  const row = (id: string, stage: QueueItem["stage"], createdAt: string, readyInS: number | null = null) => ({ id, stage, createdAt, readyInS });
  const order = sortQueue([
    row("downloading", "downloading", "2026-10-01"),
    row("queued-2nd", "queued", "2026-10-02", 50),
    row("failed-old", "failed", "2026-10-01"),
    row("queued-1st", "queued", "2026-10-04", 30),
    row("parsing", "parsing", "2026-10-03", 10),
    row("failed-new", "failed", "2026-10-05"),
  ]).map((i) => i.id);
  check(
    "failures first (they need a click), then what is ready soonest, downloads last",
    order.join(",") === "failed-new,failed-old,parsing,queued-1st,queued-2nd,downloading"
  );
  const unknownTimes = sortQueue([
    row("b", "queued", "2026-10-02"),
    row("down", "downloading", "2026-10-01"),
    row("a", "queued", "2026-10-01"),
    row("run", "parsing", "2026-10-03"),
  ]).map((i) => i.id);
  check("without times: running, then the queue in its order", unknownTimes.join(",") === "run,a,b,down");
  check(
    "waits are rounded up, minutes from two on",
    waitParts(3).n === 5 && waitParts(61).n === 70 && waitParts(61).unit === "seconds" && waitParts(170).unit === "minutes" && waitParts(170).n === 3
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
    "the year shows only on matches from another year",
    rowDate("2026-10-01T19:00:00Z", "pl", now) === "1 paź" && rowDate("2025-10-01T19:00:00Z", "pl", now) === "1 paź 2025"
  );
  await uploads();
  await queueRecovery();
}

/** Lost analyses, waiting times and what the player is told. */
async function queueRecovery() {
  const keys = new Map<string, string>();
  const store: AliveStore = {
    owner: async (id) => keys.get(id) ?? null,
    claim: async (id, me, dead) => {
      const v = keys.get(id);
      if (v !== undefined && v !== me && v !== dead) return false;
      keys.set(id, me);
      return true;
    },
    refresh: async (id, me) => void (await store.claim(id, me)),
    release: async (id, owner) => void (keys.get(id) === owner && keys.delete(id)),
  };
  const release = await claimAnalysis(store, "u1");
  check("an analysis is claimed once", release !== null && (await claimAnalysis(store, "u1")) === null);
  keys.set("u1", "other-host:1:x");
  await release?.();
  check("finishing never drops another process's claim", keys.has("u1"));
  keys.clear();

  const DEAD_PID = 2 ** 22 + 1; // above Linux's largest pid
  keys.set("crashed", `${hostname()}:${DEAD_PID}:x`);
  keys.set("elsewhere", "other-host:1:x");
  keys.set("samePid", `${hostname()}:${process.pid}:before-a-restart`);
  const releaseRunning = await claimAnalysis(store, "running");
  const now = Date.now();
  const job = (uploadId: string, ageS: number) => ({ data: { uploadId }, processedOn: now - ageS * 1000 });
  const jobs = [job("crashed", 5), job("elsewhere", 90), job("samePid", 5), job("running", 300), job("silent", 90), job("starting", 5)];
  const suspects = new Set<string>();
  const look = async () => (await deadJobs(jobs, store, suspects, now)).map((d) => d.job.data.uploadId).join();
  check("a job of a dead process is given up at once", (await look()) === "crashed,samePid");
  check("a job without a key only after a second look", (await look()) === "crashed,samePid,silent");
  await look();
  keys.set("silent", "other-host:1:x");
  check("a process back from a pause keeps its job", (await look()) === "crashed,samePid");
  const takeover = await claimAnalysis(store, "crashed");
  check("a dead worker's claim can be taken over", takeover !== null);
  await takeover?.();
  await releaseRunning?.();

  const line = [
    { id: "a", running: true, progress: 50 },
    { id: "b", running: true, progress: 0 },
    { id: "c", running: false, progress: 0 },
    { id: "d", running: false, progress: 0 },
    { id: "e", running: false, progress: 0 },
  ];
  const f = queueForecast(line, 20_000);
  check("running analyses finish by their progress", f.get("a")?.readyInS === 10 && f.get("b")?.readyInS === 20 && f.get("a")?.ahead === null);
  check("waiting ones take the first free process", f.get("c")?.readyInS === 30 && f.get("d")?.readyInS === 40 && f.get("e")?.readyInS === 50);
  check("place in the queue", f.get("c")?.ahead === 0 && f.get("e")?.ahead === 2);
  const unknown = queueForecast(line, null);
  check("no recent analyses: the place, but no time", unknown.get("e")?.ahead === 2 && unknown.get("e")?.readyInS === null);

  check(
    "failure reasons",
    failureReason("This is a CS:GO demo. Only CS2 demos can be analysed.") === "csgo" &&
      failureReason("This file is not a CS2 demo") === "notDemo" &&
      failureReason("Demo file is corrupt or not a CS2 demo") === "damaged" &&
      failureReason("The packed file is damaged") === "damaged" &&
      failureReason("job stalled more than allowable limit") === "interrupted" &&
      failureReason("The replay is no longer available on Valve's servers") === "gone" &&
      failureReason("OutOfBytesError") === "damaged" &&
      failureReason("R2 GET demos/x.dem failed: 404 Not Found") === "missing" &&
      failureReason("Demo not found (404) for https://x") === "notReady" &&
      failureReason(null) === "server"
  );
  check(
    "a demo newer than the parser is not called damaged and can be run again",
    failureReason("Error: EntityNotFound") === "unread" && !needsNewFile("unread")
  );
  check("a bad file needs another one, a broken analysis a retry", needsNewFile("damaged") && needsNewFile("gone") && !needsNewFile("interrupted") && !needsNewFile("server"));
  check("only passing faults run again by themselves", isTransient("read ECONNRESET") && isTransient("Server has closed the connection.") && isTransient("Connection is closed.") && isTransient("Can't reach database server at `db:5432`") && !isTransient("The packed file is damaged"));
}

/** Uses the system bzip2 (on CI images and every Linux / macOS). */
const bzip2Sync = (data: Buffer) => execFileSync("bzip2", ["-c"], { input: data, maxBuffer: 1 << 26 });

/** Demo uploads: streamed to disk, packed files unpacked on the way. */
async function uploads() {
  const dir = await mkdtemp(join(tmpdir(), "cs2a-upload-"));
  // Bigger than any stream buffer and not compressible to nothing.
  const demo = Buffer.concat([Buffer.from("PBDEMS2\0"), Buffer.from(Array.from({ length: 3_000_000 }, (_, i) => (i * i) >> 7 & 0xff))]);
  const send = async (name: string, body: Buffer, opts: { maxBytes?: number; fieldsLast?: boolean } = {}) => {
    const form = new FormData();
    if (!opts.fieldsLast) form.set("keepDemo", "true");
    form.set("file", new File([new Uint8Array(body)], name));
    if (opts.fieldsLast) form.set("keepDemo", "true");
    const packed = new Response(form);
    const bytes = new Uint8Array(await packed.arrayBuffer());
    const req = new Request("http://localhost/api/uploads", {
      method: "POST",
      body: bytes,
      headers: { "content-type": packed.headers.get("content-type")!, "content-length": String(bytes.length) },
    });
    return receiveDemo(req, { dir, maxBytes: opts.maxBytes });
  };
  const refused = async (...args: Parameters<typeof send>) =>
    send(...args).then(() => null, (err: unknown) => (err instanceof UploadError ? `${err.status} ${err.message}` : `unexpected ${err}`));

  for (const [name, body] of [
    ["m.dem", demo],
    ["m.dem.gz", gzipSync(demo)],
    ["m.dem.zst", zstdCompressSync(demo)],
    ["m.DEM.ZST", zstdCompressSync(demo)],
    ["m.dem.bz2", bzip2Sync(demo)],
  ] as const) {
    const got = await send(name, body);
    check(`${name} arrives whole`, demo.equals(await readFile(got.path)) && got.size === demo.length);
    check(`${name} is stored under the demo's own name`, /^m\.dem$/i.test(got.fileName));
    await got.discard();
  }
  const late = await send("m.dem", demo, { fieldsLast: true });
  check("form fields are read before and after the file", late.field("keepDemo") === "true" && late.field("nope") === null);
  await late.discard();

  check("other files are refused", (await refused("notes.txt", demo)) === "400 Only .dem files are accepted");
  check("a renamed file is refused", (await refused("m.dem", Buffer.alloc(100_000, 65))) === "400 This file is not a CS2 demo");
  check("a CS:GO demo is refused, also packed", (await refused("m.dem.gz", gzipSync(Buffer.concat([Buffer.from("HL2DEMO\0"), demo])))) === "400 This is a CS:GO demo. Only CS2 demos can be analysed.");
  check("a tiny file is refused", (await refused("m.dem", Buffer.from("PB"))) === "400 This file is not a CS2 demo");
  for (const [name, body] of [["m.dem.gz", gzipSync(demo)], ["m.dem.bz2", bzip2Sync(demo)]] as const) {
    check(`a cut ${name} is refused`, (await refused(name, body.subarray(0, body.length >> 1))) === "400 The packed file is damaged");
  }
  const damaged = Buffer.from(zstdCompressSync(demo));
  damaged.fill(0, 0, 4);
  check("a .zst that is not one is refused", (await refused("m.dem.zst", damaged)) === "400 The packed file is damaged");
  check("the size limit counts unpacked bytes", (await refused("m.dem.zst", zstdCompressSync(demo), { maxBytes: 1_000_000 })) === "413 File too large (max 700MB)");
  check("refused uploads leave nothing behind", (await readdir(dir)).length === 0);

  const stale = join(dir, "old.part");
  await writeFile(stale, "x");
  await writeFile(join(dir, "new.part"), "x");
  await writeFile(join(dir, "kept.dem"), "x");
  await utimes(stale, new Date(0), new Date(0));
  check("only uploads that stopped long ago are swept", (await sweepPartialUploads(1000, dir)) === 1 && (await readdir(dir)).sort().join() === "kept.dem,new.part");

  check("packing by name", demoPacking("a.dem") === "none" && demoPacking("a.dem.bz2") === "bz2" && demoPacking("a.zst") === null && demoPacking("a.dem.zip") === null);
  check("unpacked name", unpackedName("1-ab.dem.zst") === "1-ab.dem" && unpackedName("a.dem") === "a.dem");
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
