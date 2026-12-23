/**
 * Local test environment seed (S20), run by `npm run setup:local` (and by the
 * `setup` service of docker-compose.yml on every `docker compose up`).
 *
 * Safe to run again: it never deletes anything and skips what is already
 * there.
 *  1. Creates the S3 bucket when demos go to a self-hosted store (the MinIO
 *     of docker-compose.yml, R2_ENDPOINT set).
 *  2. Creates the test account (LOCAL_USER, admin, high monthly limit) with
 *     three analysed sample matches. The matches are the E2E fixture demo
 *     (src/lib/parsers/fixture-demo.ts) run through the real pipeline, so the
 *     report, replay, mechanics and the rest work right after setup. The
 *     fixture parser is switched on for this process only; the app and the
 *     workers parse real demos with demoparser2.
 *  3. Gives the test account three friends (its teammates in those demos) with
 *     3–6 analysed matches each, so /friends has a ranking to show.
 *  4. Downloads a real CS2 demo (de_mirage, 60 MB, demoparser2's test demo)
 *     to data/przyklad/ for testing the upload. SKIP_SAMPLE_DEMO=1 skips it.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import bcrypt from "bcryptjs";
import { PrismaClient, type Prisma } from "@prisma/client";
import { parseAndPersistDemo } from "../src/lib/parsers/persist-demo";
import { parseAndPersistReplayData } from "../src/lib/parsers/persist-replay";
import { decodeRoundTicks } from "../src/lib/replay/round-ticks";
import { deleteUploadDemo } from "../src/lib/storage/demo-store";
import { getR2Config, r2EnsureBucket } from "../src/lib/storage/r2";
import { refreshNorms } from "../src/lib/norms/persist";
import { refreshPlanAfterAnalysis } from "../src/lib/coach/persist";
import { getDemoMatchId, setDemoMatchId } from "../src/lib/demo/demo-match";
import {
  DEFAULT_FIXTURE_ROUNDS,
  FIXTURE_PLAYER_STEAM_ID,
  FIXTURE_RUN_SPEED,
  fixtureDemoText,
  type FixtureOutcome,
} from "../src/lib/parsers/fixture-demo";

// Read by loadDemoParser() on its first call, which happens below.
process.env.E2E_FIXTURE_DEMOS = "1";

/** Shown in docs/TESTOWANIE.md. @cs2analyst.local can't be registered, so nobody else can take it. */
const LOCAL_USER = {
  email: "test@cs2analyst.local",
  password: "test1234",
  name: "Gracz testowy",
};

const SAMPLE_DEMO = {
  url: "https://raw.githubusercontent.com/LaihoE/demoparser/45ca85aeac8fb0de9d385124d2c7fe0e7b8ff0c8/src/parser/test_demo.dem",
  sha256: "84a1a4191302bdd2a3bbb5a727842093744b1fb1a228aeec630369e44b622cb2",
  path: join(process.cwd(), "data", "przyklad", "de_mirage-przyklad.dem"),
};

const LOSS_ROUNDS: FixtureOutcome[] = [
  "T:elim", "CT:elim", "CT:elim", "T:bomb", "CT:defuse", "CT:elim",
  "T:elim", "CT:time", "CT:elim", "T:elim", "CT:elim", "CT:elim",
  "CT:elim", "T:bomb", "CT:elim", "T:elim", "CT:elim",
];

const CLOSE_WIN_ROUNDS: FixtureOutcome[] = [
  "CT:elim", "T:elim", "T:bomb", "CT:elim", "T:elim", "CT:defuse", "T:elim",
  "CT:elim", "T:elim", "T:bomb", "CT:elim", "T:elim",
  "CT:elim", "T:elim", "CT:defuse", "CT:elim", "T:bomb", "CT:elim", "CT:elim", "CT:elim", "CT:elim",
];

const SAMPLES = [
  { seed: 1, rounds: DEFAULT_FIXTURE_ROUNDS, daysAgo: 1, fileName: "przyklad-mirage-wygrana.dem" },
  { seed: 3, rounds: LOSS_ROUNDS, daysAgo: 2, fileName: "przyklad-mirage-przegrana.dem" },
  { seed: 4, rounds: CLOSE_WIN_ROUNDS, daysAgo: 3, fileName: "przyklad-mirage-blisko.dem" },
];

type Sample = (typeof SAMPLES)[number];

/** Teammates of the sample player: accounts nobody can sign in to. They analysed the same matches, and up to three more. */
const FRIEND_SAMPLES: Sample[] = [
  ...SAMPLES,
  { seed: 5, rounds: CLOSE_WIN_ROUNDS, daysAgo: 4, fileName: "przyklad-mirage-4.dem" },
  { seed: 6, rounds: LOSS_ROUNDS, daysAgo: 6, fileName: "przyklad-mirage-5.dem" },
  { seed: 7, rounds: DEFAULT_FIXTURE_ROUNDS, daysAgo: 8, fileName: "przyklad-mirage-6.dem" },
];
const FRIENDS = [
  { email: "bartek@cs2analyst.local", name: "Bartek", steamId: "76561198000000002", matches: 6 },
  { email: "czarek@cs2analyst.local", name: "Czarek", steamId: "76561198000000003", matches: 4 },
  { email: "dawid@cs2analyst.local", name: "Dawid", steamId: "76561198000000004", matches: 3 },
];

const prisma = new PrismaClient();

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(20, 0, 0, 0);
  return d;
}

async function ensureBucket() {
  const cfg = getR2Config();
  if (!cfg || !process.env.R2_ENDPOINT) return;
  // MinIO may still be starting when compose runs this.
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await r2EnsureBucket(cfg);
      console.log(`setup: magazyn dem (${cfg.endpoint}, bucket "${cfg.bucket}"): ${result === "created" ? "utworzony" : "jest"}`);
      return;
    } catch (err) {
      if (attempt >= 10) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function analyseSample(userId: string, s: Sample): Promise<string> {
  const date = daysAgo(s.daysAgo);
  const text = fixtureDemoText(s.seed, s.rounds);
  const upload = await prisma.demoUpload.create({
    data: {
      userId,
      fileName: s.fileName,
      fileSize: Buffer.byteLength(text),
      fileUrl: "",
      status: "QUEUED",
      createdAt: date,
    },
  });
  const filePath = join(tmpdir(), `cs2analyst-seed-${upload.id}.dem`);
  await writeFile(filePath, text);
  await prisma.demoUpload.update({ where: { id: upload.id }, data: { fileUrl: filePath } });
  try {
    const { matchId, replayStored } = await parseAndPersistDemo(prisma, { uploadId: upload.id, filePath });
    if (!replayStored) throw new Error(`replay data was not stored for ${s.fileName}`);
    await prisma.match.update({ where: { id: matchId }, data: { date } });
  } finally {
    // The sample's "demo" is a small text file; it never stays around.
    await deleteUploadDemo(prisma, upload.id);
    await unlink(filePath).catch(() => {});
  }
  return upload.id;
}

/**
 * Sample analyses made before 2026-12-23 hold the fixture's old speeds, which
 * now read 4× too slow (real demos were always 4× too fast in storage and are
 * corrected on read, see round-ticks.ts). Store their replay data again.
 */
async function repairSampleSpeeds(userId: string) {
  for (const s of SAMPLES) {
    const upload = await prisma.demoUpload.findFirst({
      where: { userId, fileName: s.fileName, status: "COMPLETED", matchId: { not: null } },
      select: { id: true, matchId: true },
    });
    const ticks = await prisma.roundTicks.findFirst({ where: { round: { matchId: upload?.matchId ?? "" } } });
    if (!upload?.matchId || !ticks) continue;
    const top = Math.max(...decodeRoundTicks(ticks).flatMap((f) => f.players.map((p) => Math.hypot(p.velX, p.velY))));
    if (top > FIXTURE_RUN_SPEED / 2) continue;
    const filePath = join(tmpdir(), `cs2analyst-seed-${upload.id}.dem`);
    await writeFile(filePath, fixtureDemoText(s.seed, s.rounds));
    try {
      await parseAndPersistReplayData(prisma, upload.matchId, filePath);
      // Findings rebuild on the next view, from freshly computed stats.
      const where = { matchId: upload.matchId };
      await prisma.$transaction([
        prisma.mechanicsStats.deleteMany({ where }),
        prisma.aimStats.deleteMany({ where }),
        prisma.utilityStats.deleteMany({ where }),
        prisma.tacticsStats.deleteMany({ where }),
        prisma.match.update({ where: { id: upload.matchId }, data: { findingsVersion: null } }),
      ]);
      console.log(`setup: poprawiona prędkość graczy w ${s.fileName}`);
    } finally {
      await unlink(filePath).catch(() => {});
    }
  }
}

async function seedAccount() {
  const existing = await prisma.user.findUnique({ where: { email: LOCAL_USER.email }, select: { id: true } });
  if (existing) {
    console.log(`setup: konto testowe ${LOCAL_USER.email} już jest, pomijam przykładowe analizy`);
    await repairSampleSpeeds(existing.id);
    return;
  }
  // steamId is unique: link the sample player only if nobody holds it yet.
  const steamTaken = await prisma.user.findUnique({ where: { steamId: FIXTURE_PLAYER_STEAM_ID }, select: { id: true } });
  const user = await prisma.user.create({
    data: {
      email: LOCAL_USER.email,
      name: LOCAL_USER.name,
      password: await bcrypt.hash(LOCAL_USER.password, 10),
      steamId: steamTaken ? null : FIXTURE_PLAYER_STEAM_ID,
      monthlyDemoLimit: 1000,
      // So the admin panel can be tested too. Local test database only.
      role: "ADMIN",
    },
  });

  const started = Date.now();
  let lastUploadId = "";
  for (const s of SAMPLES) {
    lastUploadId = await analyseSample(user.id, s);
    console.log(`setup: przykładowa analiza ${s.fileName} gotowa`);
  }
  await refreshNorms(prisma);
  await refreshPlanAfterAnalysis(prisma, lastUploadId);
  console.log(
    `setup: konto testowe ${LOCAL_USER.email} / ${LOCAL_USER.password} z ${SAMPLES.length} analizami (${((Date.now() - started) / 1000).toFixed(1)} s)`
  );
}

/** Skips what is there; a friend the player removed stays removed (the friendship is only made with the account). */
async function seedFriends() {
  const me = await prisma.user.findUniqueOrThrow({ where: { email: LOCAL_USER.email }, select: { id: true } });
  let added = 0;
  for (const { email, name, steamId, matches } of FRIENDS) {
    const holder = await prisma.user.findUnique({ where: { steamId }, select: { email: true } });
    if (holder && holder.email !== email) continue;
    const friend = await prisma.user.upsert({
      where: { email },
      update: {},
      create: { email, name, steamId, friendsAnswered: { create: { requesterId: me.id, status: "accepted", source: "match", acceptedAt: new Date() } } },
      select: { id: true, uploads: { where: { status: "COMPLETED" }, select: { fileName: true } } },
    });
    const have = new Set(friend.uploads.map((u) => u.fileName));
    for (const s of FRIEND_SAMPLES.slice(0, matches)) {
      if (have.has(s.fileName)) continue;
      await analyseSample(friend.id, s);
      added++;
    }
  }
  if (added > 0) console.log(`setup: znajomi konta testowego (${FRIENDS.map((f) => f.name).join(", ")}), ${added} analiz`);
}

async function fileSha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(path), hash);
  return hash.digest("hex");
}

/** Best effort: setup still succeeds offline, the guide says where else to get a demo. */
async function downloadSampleDemo() {
  if (process.env.SKIP_SAMPLE_DEMO === "1") return;
  const exists = await access(SAMPLE_DEMO.path).then(
    () => true,
    () => false
  );
  if (exists) {
    console.log(`setup: przykładowe demo jest w data/przyklad/`);
    return;
  }
  const part = `${SAMPLE_DEMO.path}.part`;
  try {
    await mkdir(join(process.cwd(), "data", "przyklad"), { recursive: true });
    console.log("setup: pobieram przykładowe demo (de_mirage, 60 MB)…");
    const res = await fetch(SAMPLE_DEMO.url);
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as WebReadableStream), createWriteStream(part));
    if ((await fileSha256(part)) !== SAMPLE_DEMO.sha256) throw new Error("zła suma kontrolna");
    await rename(part, SAMPLE_DEMO.path);
    console.log("setup: przykładowe demo zapisane w data/przyklad/de_mirage-przyklad.dem");
  } catch (err) {
    await unlink(part).catch(() => {});
    console.warn(
      `setup: nie udało się pobrać przykładowego dema (${err instanceof Error ? err.message : String(err)}). ` +
        "Wgraj dowolne własne demo, patrz docs/TESTOWANIE.md."
    );
  }
}

/**
 * /demo (S21) shows the newest pro demo; a fresh local setup has none, so the
 * example is the test account's first sample analysis (local database only).
 */
async function ensureDemoMatch() {
  if (await getDemoMatchId(prisma)) return;
  const sample = await prisma.demoUpload.findFirst({
    where: { user: { email: LOCAL_USER.email }, status: "COMPLETED", deletedAt: null, matchId: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { matchId: true },
  });
  if (sample?.matchId && (await setDemoMatchId(prisma, sample.matchId))) {
    console.log("setup: przykładowa analiza bez logowania: http://localhost:3000/demo");
  }
}

interface MapZonesFile {
  zones: Prisma.MapZoneCreateManyInput[];
  callouts: Prisma.MapCalloutCreateManyInput[];
}

/**
 * Positions assigned on /callouts live in the database. prisma/map-zones.json
 * (npm run zones:export) carries them to a fresh database; a map that already
 * has its own zones or corrections is left alone.
 */
async function importMapZones() {
  const seed = JSON.parse(await readFile(join(process.cwd(), "prisma", "map-zones.json"), "utf8")) as MapZonesFile;
  const zoned = new Set((await prisma.mapZone.groupBy({ by: ["map"] })).map((r) => r.map));
  const corrected = new Set((await prisma.mapCallout.groupBy({ by: ["map"] })).map((r) => r.map));
  const zones = seed.zones.filter((z) => !zoned.has(z.map));
  const callouts = seed.callouts.filter((c) => !corrected.has(c.map));
  if (zones.length > 0) await prisma.mapZone.createMany({ data: zones });
  if (callouts.length > 0) await prisma.mapCallout.createMany({ data: callouts });
  if (zones.length + callouts.length > 0) console.log(`setup: pozycje na mapach: ${zones.length} stref, ${callouts.length} poprawek nazw`);
}

async function main() {
  await ensureBucket();
  await importMapZones();
  await seedAccount();
  await seedFriends();
  await ensureDemoMatch();
  await downloadSampleDemo();
  console.log("setup: gotowe");
}

main()
  .catch((err) => {
    console.error("setup nie powiódł się:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
