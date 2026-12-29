/**
 * Regression test for live replay sessions: the server clock seen from the
 * viewer, catching up with the leader, message order, who may lead, expiry.
 * No database, Redis or network needed.
 */
import {
  bestOffset,
  clockSample,
  correction,
  isNewer,
  leaderClock,
  leaderTick,
  nextSeq,
  SOFT_LIMIT_S,
} from "../src/lib/replay/live-sync";
import {
  LEADER_GONE_MS,
  PING_MS,
  PRESENCE_MS,
  SESSION_MAX_MS,
  STREAM_TICK_MS,
  canLead,
  liveTrouble,
  liveKeys,
  mergeMembers,
  sessionTtl,
  trustedAt,
} from "../src/lib/live/rules";
import { LEADER_BEAT_MS, type LiveState } from "../src/lib/replay/live";
import { livePresencePostSchema, liveStatePostSchema } from "../src/lib/replay/live-schema";
import { CURSOR_FADE_MS, CURSOR_NAME_MS, CURSOR_REST_MS, CursorTrail } from "../src/lib/replay/live-cursor";
import { TICK_RATE } from "../src/lib/replay/types";
import { quietSpot } from "../src/components/replay/notes/quiet-side";
import { RATE_RULES } from "../src/lib/security/rate-limit";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

// ─── Server clock ────────────────────────────────────────
{
  // Server 5 s ahead, 40 ms each way, 30 ms of work on the server.
  const s = clockSample(1_000, { received: 6_040, sent: 6_070 }, 1_110);
  check("offset without network and server time", near(s.offset, 5_000) && near(s.rtt, 80));
  // 10 ms there, 190 ms back: wrong by half the difference, no more than rtt / 2.
  const skewed = clockSample(1_000, { received: 6_010, sent: 6_010 }, 1_200);
  check("an uneven network is off by at most half the round trip", Math.abs(skewed.offset - 5_000) <= skewed.rtt / 2);
  check("the quickest sample wins", bestOffset([skewed, s]) === s.offset);
  check("no samples → no offset", bestOffset([]) === null);
}

// ─── Order ───────────────────────────────────────────────
check("an older or repeated message is dropped", !isNewer(5, 5) && !isNewer(4, 5) && isNewer(6, 5));
check("numbers grow within one millisecond", nextSeq(1_000, 900) === 1_001);
check("numbers grow across a reload of the leader", nextSeq(0, 1_798_000_000_123.7) === 1_798_000_000_123);

// ─── Position ────────────────────────────────────────────
{
  const round = { startTick: 1_000, endTick: 9_000 };
  const at = 50_000;
  check("paused: exactly the leader's tick", leaderTick({ tick: 2_000, playing: false, speed: 4 }, at, at + 9_999, round) === 2_000);
  check("playing 1×: 64 ticks a second", leaderTick({ tick: 2_000, playing: true, speed: 1 }, at, at + 1_500, round) === 2_096);
  check("playing 4×", leaderTick({ tick: 2_000, playing: true, speed: 4 }, at, at + 1_500, round) === 2_384);
  check("never past the end of the round", leaderTick({ tick: 8_990, playing: true, speed: 4 }, at, at + 60_000, round) === 9_000);
  check("a state from the future doesn't go back", leaderTick({ tick: 2_000, playing: true, speed: 1 }, at, at - 300, round) === 2_000);
}

// ─── Where the team is, for somebody in another round ────
{
  const s = { clock: 75, playing: true, speed: 2, loading: undefined };
  check("the leader's clock runs with the speed and stops at 0", leaderClock(s, 0, 5_000) === 65 && leaderClock(s, 0, 90_000) === 0);
  check("paused it stands; loading or unknown has none", leaderClock({ ...s, playing: false }, 0, 5_000) === 75 && leaderClock({ ...s, loading: true }, 0, 0) === null && leaderClock({ ...s, clock: undefined }, 0, 0) === null);
}

// ─── The leader's pointer ────────────────────────────────
{
  const trail = new CursorTrail();
  check("nothing before the first point", trail.at(0) === null);
  trail.push({ x: 0, y: 0 }, 1_000);
  check("appears at once where it points", trail.at(1_000)?.x === 0 && trail.at(1_000)?.alpha === 1);
  for (let i = 1; i <= 5; i++) trail.push({ x: i * 100, y: 0 }, 1_000 + i * 100);
  let last = -1;
  let biggest = 0;
  for (let t = 1_500; t <= 1_600; t += 10) {
    const { x } = trail.at(t)!;
    if (last >= 0) biggest = Math.max(biggest, x - last);
    if (x < last) biggest = Infinity;
    last = x;
  }
  check("ten points a second are one even way", near(last, 500) && biggest <= 10.001);
  const rest = 1_500 + CURSOR_REST_MS;
  check("the name goes 2 s after the pointer appeared, also while it moves; the dot stays", trail.at(1_700)?.name === 1 && trail.at(1_700)?.still === 1_000 + CURSOR_NAME_MS - 1_700 && trail.at(3_100)?.name === 0.5 && trail.at(3_100)?.still === 0 && trail.at(3_200)?.name === 0 && trail.at(3_200)?.alpha === 1);
  check("stands still, asks for no frames until the fade", trail.at(3_300)?.still === rest - 3_300 && trail.at(rest)?.alpha === 1);
  check("fades and is gone after a rest", (trail.at(rest + CURSOR_FADE_MS / 2)?.alpha ?? 0) === 0.5 && trail.at(rest + CURSOR_FADE_MS) === null);
  trail.push({ x: 5, y: 5 }, 8_000);
  for (let t = 9_000; t <= 20_000; t += 1_000) trail.push({ x: 5, y: 5 }, t);
  check("somewhere anew, it says whose it is again", trail.at(8_500)?.name === 1 && trail.at(12_000)?.name === 0);
  check("a held finger that repeats its place stays", trail.at(20_900)?.alpha === 1);
  trail.push({ x: 5, y: 5, off: true }, 21_000);
  check("off the map it goes at once", trail.at(21_000 + CURSOR_FADE_MS / 2)?.alpha === 0.5 && trail.at(21_000 + CURSOR_FADE_MS) === null);
  trail.push({ x: 5, y: 5, off: true }, 30_000);
  check("gone twice is still gone", trail.at(30_000) === null);
  trail.push({ x: 0, y: 0, z: 1 }, 40_000);
  trail.push({ x: 900, y: 0, z: -1 }, 40_100);
  check("onto the other floor it jumps, never slides across the picture", trail.at(40_100)?.x === 900);
}

// ─── The note's sentence over the map ────────────────────
{
  const map = { w: 800, h: 600 };
  const long = { w: 560, h: 50 };
  const block = { w: 360, h: 90 };
  const spot = (players: { x: number; y: number }[], boxes = [long, block]) => quietSpot(players, map, boxes, () => []);
  const at = (...xs: number[]) => xs.map((x) => ({ x, y: 580 }));
  check("the long sentence stays while it hides nobody", spot([]).box === 0 && spot(at(650)).box === 0 && spot(at(650)).side === "left");
  const freed = spot(at(300));
  check("where the long one always hides somebody, the small block goes to a free corner", spot(at(300), [long]).side === "center" && freed.box === 1 && freed.side === "right");
  check("no better as a block: the long one in the middle", spot(at(100, 400, 700)).box === 0 && spot(at(100, 400, 700)).side === "center");
}

/** Plays `seconds` at 60 fps against a leader who started `gapS` ahead. */
function simulate(gapS: number, speed: number, seconds: number) {
  const dt = 1 / 60;
  const perSecond = TICK_RATE * speed;
  let me = 0;
  let leader = gapS * perSecond;
  let jumps = 0;
  let backwards = false;
  for (let t = 0; t < seconds; t += dt) {
    const before = me;
    me += dt * perSecond;
    leader += dt * perSecond;
    const c = correction(leader - me, speed, dt);
    if (c.type === "jump") {
      jumps++;
      me = leader;
    } else if (c.type === "nudge") me += c.ticks;
    if (me < before) backwards = true;
  }
  return { gap: Math.abs(leader - me) / perSecond, jumps, backwards };
}
for (const speed of [0.5, 1, 4]) {
  const behind = simulate(0.3, speed, 2);
  check(`${speed}×: 0.3 s behind closes within 2 s without a jump`, behind.gap < 0.02 && behind.jumps === 0);
  const ahead = simulate(-0.3, speed, 2);
  check(`${speed}×: 0.3 s ahead closes and the picture never runs back`, ahead.gap < 0.02 && !ahead.backwards);
  const far = simulate(3, speed, 0.1);
  check(`${speed}×: 3 s apart is one jump`, far.jumps === 1 && far.gap < 0.02);
}
check("a few milliseconds are left alone", correction(0.3, 1, 1 / 60).type === "none");
check("the limit is in seconds of watching, not ticks", correction(SOFT_LIMIT_S * TICK_RATE * 4 - 1, 4, 1 / 60).type === "nudge");

// ─── Who, how long ───────────────────────────────────────
{
  const v = { link: "open", down: false, leading: false, leaderOnline: true };
  check("nothing wrong, connecting included", liveTrouble(v) === null && liveTrouble({ ...v, link: "connecting" }) === null);
  check("the leader vanished: said to everybody but the leader", liveTrouble({ ...v, leaderOnline: false }) === "away" && liveTrouble({ ...v, leaderOnline: false, leading: true }) === null);
  check("our own broken link comes before the leader's", liveTrouble({ ...v, link: "lost", down: true, leaderOnline: false }) === "reconnecting" && liveTrouble({ ...v, down: true, leaderOnline: false }) === "down");
}
check("owner and coach lead, a player doesn't", canLead("OWNER") && canLead("COACH") && !canLead("PLAYER") && !canLead(undefined));
{
  const t0 = 1_798_000_000_000;
  check("fresh session waits for the leader", sessionTtl(t0, t0) === LEADER_GONE_MS);
  check("near the end only what is left", sessionTtl(t0, t0 + SESSION_MAX_MS - 5_000) === 5_000);
  check("after the maximum it is over", sessionTtl(t0, t0 + SESSION_MAX_MS + 1) === 0);
  check("a tab woken once a minute keeps the session", LEADER_GONE_MS > 60_000 + STREAM_TICK_MS);
  check("presence outlives two missed checks", PRESENCE_MS > 3 * STREAM_TICK_MS && PING_MS <= 30_000);
  check("the leader's clock can't move the state far", trustedAt(t0 + 60_000, t0) === t0 && trustedAt(0, t0) === t0 - 5_000);
  check("a normal delay is kept", trustedAt(t0 - 80, t0) === t0 - 80);
}
{
  const people = mergeMembers([
    { userId: "b", name: "trax", following: false },
    { userId: "a", name: "dogi", following: false },
    { userId: "a", name: "dogi", following: true },
  ]);
  check("two tabs are one person, watching along wins", people.length === 2 && people[0].name === "dogi" && people[0].following);
  check("still alone when every tab is", people[1].following === false);
}
{
  const a = liveKeys("m1", "t1");
  check("one session per match and team", a.session !== liveKeys("m1", "t2").session && a.session !== liveKeys("m2", "t1").session);
  check("keys of a session differ", new Set(Object.values(a)).size === 4);
}

// ─── Messages ────────────────────────────────────────────
{
  const state: LiveState = { round: 3, tick: 5_000.25, playing: true, speed: 1, selected: null, view: { cx: 512, cy: 512, zoom: 1 } };
  const post = (s: unknown) => liveStatePostSchema.safeParse({ key: "0123456789", at: 1, seq: 1, state: s }).success;
  check("a state without a drawing is fine", post(state));
  check("round 0, infinite tick, 100× are refused", !post({ ...state, round: 0 }) && !post({ ...state, tick: Infinity }) && !post({ ...state, speed: 100 }));
  check("41 shapes are refused", !post({ ...state, shapes: Array.from({ length: 41 }, () => ({ type: "pin", color: "lime", at: [0, 0] })) }));
  check("the leader's open note goes along; without it, as from an older page, the state is still fine", post({ ...state, note: "cmy0", drawing: true }) && post({ ...state, note: null }) && !post({ ...state, note: "x".repeat(41) }));
  const key = "0123456789";
  const cursor = { x: -1200, y: 340.5, z: -500 };
  const parsed = liveStatePostSchema.safeParse({ key, cursor });
  check("the pointer goes by itself or with a state", parsed.success && !("state" in parsed.data) && liveStatePostSchema.safeParse({ key, at: 1, seq: 1, state, cursor }).success);
  check("a broken state is not taken for a pointer", !liveStatePostSchema.safeParse({ key, at: 1, seq: 1, state: { ...state, round: 0 }, cursor }).success);
  check("a pointer off the world is refused", !liveStatePostSchema.safeParse({ key, cursor: { x: 1e9, y: 0 } }).success && !liveStatePostSchema.safeParse({ key, cursor: { x: NaN, y: 0 } }).success);
  check("clock check needs nothing else", livePresencePostSchema.safeParse({}).success && !livePresencePostSchema.safeParse({ mode: "kick" }).success);
  const perMinute = (60_000 / 1_000) * 10 + 60_000 / LEADER_BEAT_MS;
  check("the rate limit fits ten states a second", RATE_RULES.replayLive.max * (60_000 / RATE_RULES.replayLive.windowMs) > perMinute * 1.2);
}

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) failed++;
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed > 0 ? 1 : 0);
