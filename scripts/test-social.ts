/**
 * Regression test for clips, highlights and friends (S25).
 * Run: npm run test:social
 *
 * Checks:
 * 1. highlights: won clutches (per-round sides, as on the match page),
 *    lost clutches skipped, 3K/4K/ace, quick 2Ks, retakes, team kills not
 *    counted, clip segments (margins, gaps cut, inside the round, never too
 *    long, no kill lost), marks and ranking,
 * 2. clips: film time ↔ tick, shared clip schema (range, focus, cap, links
 *    made before segments), finding/highlight share forms, export frame plan
 *    (fps, cuts, hold), file names, titles; the replay's "Klip": last 10 s,
 *    handles, kills and top fragger, drawings on the film, GIF steps,
 *    a teammate's note never on a clip (browser and server), the team play's
 *    camera, the picture of a link, an encoder that breaks halfway; what a
 *    clip or moment link may read of its round, the camera of a mistake,
 *    pins side by side, matches folded on "Akcje",
 * 3. friends ranking: direction, ties, too few matches, window,
 * 4. weekly challenges: deterministic, three groups, same week = same set,
 *    progress counts only this week's matches, by direction,
 * 5. friend invite codes, PL/EN copy for clips, friends and the new
 *    notifications, notification text.
 *
 * No demo file or database required — everything here is pure.
 */
import { isDeepStrictEqual } from "node:util";
import { detectClutchesBySide } from "@/lib/utils/clutches";
import { createSideResolver, type Side } from "@/lib/utils/sideSplit";
import { DOUBLE_KILL_S, cutSegments, detectHighlights, highlightScore, multiKind, pickHighlights, type HighlightRound } from "@/lib/clips/highlights";
import {
  EXPORT_HOLD_S,
  EXPORT_SETTINGS,
  MAX_CLIP_SECONDS,
  clipDuration,
  clipFileName,
  exportTicks,
  drawingsFit,
  findingClipShare,
  gifSettings,
  highlightClipShare,
  highlightTitle,
  MAX_CLIP_DRAWINGS,
  MAX_CLIP_SHAPES,
  replayClipText,
  sameClip,
  tickAtTime,
  timeAtTick,
  type ClipDrawing,
  type ClipSegment,
} from "@/lib/clips/clip";
import { MIN_RANKING_MATCHES, RANKING_METRICS, RANKING_WINDOW, MIN_RANKING_TRIES, axisPositions, axisSpan, buildBoard, isRankingMetric, myPlace, rankPlayers, rankingTries } from "@/lib/friends/ranking";
import { CHALLENGE_POOL, CHALLENGES_PER_WEEK, challengeDaysLeft, challengeWeek, challengesForWeek, evaluateChallenge, weekReadFrom } from "@/lib/friends/challenges";
import { clipShareSchema, parseClipShare } from "@/lib/clips/clip-schema";
import { CLIP_SECONDS, drawingsIn, edgeLimits, filmMarks, killsIn, lastSeconds, moveEdge, ownClipDrawings, replayClipShare, topFragger } from "@/lib/clips/range";
import { ownDrawings, type StoredNote } from "@/lib/clips/own-drawings";
import { drawnNick, drawnText, fitNick, nickWidth } from "@/app/s/[token]/og-nick";
import { posterDrawing, posterOf } from "@/lib/clips/poster";
import { firstWorking, type ExportJob, type ExportResult } from "@/lib/clips/export";
import { EXPORT_INSET, feedCovers, FOLLOW_ZOOM, GROUP_ZOOM_MIN, groupCamera, mistakeCamera, placePins, shareWidth } from "@/lib/canvas/clip-render";
import { MAX_FOLDS, parseFolds, withFold } from "@/lib/clips/folds";
import { flightInWindows, framesInWindows, grenadesInWindows, killsInWindows, shareWindows } from "@/lib/sharing/window";
import { NOTE_WINDOW_S, type NoteShape, type ReplayNote } from "@/lib/replay/notes";
import type { RoundData } from "@/lib/replay/types";
import { progressMetric, type MatchInput } from "@/lib/progress/metrics";
import { isFriendCode, newFriendCode, friendPath } from "@/lib/friends/load";
import { notificationView, toNotificationData } from "@/lib/notifications/text";
import { createT } from "@/lib/i18n/translate";
import { pl } from "@/lib/i18n/messages/pl";
import { en } from "@/lib/i18n/messages/en";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const T = 64;

// ─── 1. Highlights ─────────────────────────────────────────

// Team A finished on CT: a1..a5; team B finished on T: b1..b5. Rounds 1–12
// teamA plays T (sides swap at halftime), 13+ CT.
const A = ["a1", "a2", "a3", "a4", "a5"];
const B = ["b1", "b2", "b3", "b4", "b5"];
const finalTeam = new Map<string, Side>([...A.map((s) => [s, "CT"] as [string, Side]), ...B.map((s) => [s, "T"] as [string, Side])]);

const kill = (tick: number, attacker: string, victim: string, headshot = false) => ({
  tick,
  attackerSteamId: attacker,
  victimSteamId: victim,
  weapon: "ak47",
  headshot,
});

// Scores so createSideResolver sees teamA as T in round 1-12 and CT afterwards.
type R = HighlightRound & { ctScore: number; tScore: number };
const rounds: R[] = [];
let aScore = 0;
let bScore = 0;
function addRound(number: number, winnerTeam: "A" | "B", kills: ReturnType<typeof kill>[], start = number * 10_000) {
  const aSide: Side = number <= 12 ? "T" : "CT";
  if (winnerTeam === "A") aScore++;
  else bScore++;
  const winner: Side = winnerTeam === "A" ? aSide : aSide === "CT" ? "T" : "CT";
  rounds.push({ number, startTick: start, endTick: start + 115 * T, winner, kills, ctScore: aScore, tScore: bScore });
}

// R1: a1 wins a 1v3 clutch (4 teammates die first), killing 3.
addRound(1, "A", [
  kill(10_000 + 10 * T, "b1", "a2"),
  kill(10_000 + 12 * T, "b2", "a3"),
  kill(10_000 + 14 * T, "a4", "b5"),
  kill(10_000 + 15 * T, "a4", "b4"),
  kill(10_000 + 16 * T, "b3", "a4"),
  kill(10_000 + 20 * T, "b1", "a5"),
  kill(10_000 + 30 * T, "a1", "b1", true),
  kill(10_000 + 35 * T, "a1", "b2"),
  kill(10_000 + 40 * T, "a1", "b3", true),
]);
// R2: b4 gets an ace.
addRound(2, "B", [
  kill(20_000 + 5 * T, "b4", "a1"),
  kill(20_000 + 8 * T, "b4", "a2"),
  kill(20_000 + 12 * T, "b4", "a3"),
  kill(20_000 + 20 * T, "b4", "a4"),
  kill(20_000 + 25 * T, "b4", "a5"),
]);
// R3: a2 kills 3, one of them a team kill → only 2 frags, a 2K; b1 is in a 1v2 and loses.
addRound(3, "A", [
  kill(30_000 + 5 * T, "a2", "a3"),
  kill(30_000 + 6 * T, "a2", "b2"),
  kill(30_000 + 7 * T, "a2", "b3"),
  kill(30_000 + 8 * T, "a1", "b4"),
  kill(30_000 + 9 * T, "a4", "b5"),
  kill(30_000 + 30 * T, "a1", "b1"),
]);
// R13 (teamA now CT): a3 gets a 4K spread over 50 s → the gaps are cut out.
addRound(13, "A", [
  kill(130_000 + 2 * T, "a3", "b1"),
  kill(130_000 + 20 * T, "a3", "b2"),
  kill(130_000 + 40 * T, "a3", "b3"),
  kill(130_000 + 52 * T, "a3", "b4"),
  kill(130_000 + 53 * T, "a1", "b5"),
]);

const sideAt = createSideResolver(rounds);
const highlights = detectHighlights({ rounds, finalTeamBySteamId: finalTeam, sideAt });
const byKey = new Map(highlights.map((h) => [h.key, h]));

const clutch = byKey.get("1-a1");
check("won 1v3 clutch found", clutch?.kind === "clutch" && clutch.clutch === 3 && clutch.kills === 3);
check("clutcher played T in round 1 (per-round sides)", clutch?.side === "T");
check(
  "clutch clip runs from before its first kill to after the last, uncut (kills 5 s apart)",
  !!clutch && clutch.segments.length === 1 && clutch.from === 10_000 + 27 * T && clutch.to === 10_000 + 42.5 * T
);
check("clutch marks are its kills", clutch?.marks.length === 3 && clutch.focus === 10_000 + 40 * T);
check("headshots counted", clutch?.headshots === 2);
{
  // A teammate's world death (fall/bomb, stored as attacker = victim) or a team kill
  // leaves the player alone just like an enemy kill: the clutch starts there.
  const wr: R[] = [{
    number: 1, startTick: 0, endTick: 115 * T, winner: "CT", ctScore: 1, tScore: 0,
    kills: [
      kill(10 * T, "b1", "a2"),
      kill(11 * T, "b1", "a3"),
      kill(12 * T, "a4", "a4"), // fall damage
      kill(20 * T, "a1", "a5"), // team kill → a1 alone 1v5
      kill(30 * T, "a1", "b1"),
      kill(31 * T, "a1", "b2"),
      kill(32 * T, "a1", "b3"),
      kill(33 * T, "a1", "b4"),
      kill(34 * T, "a1", "b5"),
    ],
  }];
  const wh = detectHighlights({ rounds: wr, finalTeamBySteamId: finalTeam, sideAt: createSideResolver(wr) });
  const c = wh.find((h) => h.steamId === "a1");
  check("clutch started by a fall + team kill is found (1v5)", c?.kind === "clutch" && c.clutch === 5 && c.from === 27 * T);
}
const pageClutches = detectClutchesBySide({
  rounds: rounds.map((r) => ({ id: String(r.number), number: r.number, winner: r.winner, kills: r.kills })),
  finalTeamBySteamId: finalTeam,
  sideAt,
});
check(
  "clutch matches the match page's detection (who, size, won)",
  pageClutches.some((c) => c.roundNumber === 1 && c.clutcherSteamId === "a1" && c.size === 3 && c.won)
);

const ace = byKey.get("2-b4");
check("ace found", ace?.kind === "ace" && ace.kills === 5 && ace.marks.length === 5);
check("an ace outranks a 1v3 clutch with 3 kills", (ace?.score ?? 0) > (clutch?.score ?? 0));
check("team kill is not a frag (a 2K, not a 3K, for a2)", byKey.get("3-a2")?.kind === "2k" && byKey.get("3-a2")?.marks[0] === 30_000 + 6 * T);
{
  // Exit frags: a1 kills 2 in the round and hunts a saver after the round end → no 3K.
  const exit = detectHighlights({
    rounds: [{
      number: 5, startTick: 0, endTick: 50 * T, winner: "CT",
      kills: [kill(10 * T, "a1", "b1"), kill(20 * T, "a1", "b2"), kill(53 * T, "a1", "b3")],
    }],
    finalTeamBySteamId: finalTeam,
    sideAt: (s) => s,
  });
  check("kills after the round end don't make a multi-kill", !exit.some((h) => h.key === "5-a1"));
}
check("lost clutch is not a highlight", !byKey.has("3-b1"));
const fourK = byKey.get("13-a3");
check("4K found", fourK?.kind === "4k" && fourK.kills === 4);
check(
  "waiting between kills is cut out, every kill stays",
  !!fourK && fourK.segments.length === 4 && fourK.marks.length === 4 && clipDuration(fourK.segments) === 2 + 2.5 + 3 * 5.5
);
{
  // Every highlight: segments in order, inside the round, short enough, with every mark in one of them.
  const holds = (segments: ClipSegment[], tick: number) => segments.some((x) => tick >= x.from && tick <= x.to);
  check(
    "every highlight clip is valid and loses no kill",
    highlights.every((h) => {
      const r = rounds.find((x) => x.number === h.round)!;
      return (
        h.from >= r.startTick && h.to <= r.endTick && clipDuration(h.segments) <= MAX_CLIP_SECONDS &&
        h.marks.every((x) => holds(h.segments, x)) && clipShareSchema.safeParse(highlightClipShare(h)).success
      );
    })
  );
  // Six moments 5 s of waiting apart don't fit with full margins: tighter margins, not fewer moments.
  const moments = [0, 1, 2, 3, 4, 5].map((i) => ({ from: (10 + i * 10) * T, to: (10 + i * 10) * T }));
  const tight = cutSegments(moments, { startTick: 0, endTick: 115 * T });
  check(
    "a clip that would be too long gets tighter margins",
    tight.length === 6 && clipDuration(tight) === 6 * 4.5 && moments.every((x) => holds(tight, x.from))
  );
  const crowd = cutSegments(Array.from({ length: 30 }, (_, i) => ({ from: i * 5 * T, to: i * 5 * T })), { startTick: 0, endTick: 200 * T });
  check("a deathmatch-like round still fits, keeping the end", clipDuration(crowd) <= MAX_CLIP_SECONDS && holds(crowd, 29 * 5 * T));
}
{
  // Retake: 3 CTs against 3 Ts at the plant, won by a defuse; and rounds that are none.
  const plant = (tick: number) => ({ tick, type: "PLANTED", playerSteamId: "b1" });
  const base = [kill(10 * T, "a1", "b4"), kill(11 * T, "a1", "b5"), kill(12 * T, "b1", "a4"), kill(13 * T, "b1", "a5")];
  const round = (over: Partial<R>): R => ({
    number: 14, startTick: 0, endTick: 60 * T, winner: "CT", ctScore: 1, tScore: 0,
    kills: [...base, kill(30 * T, "a2", "b1"), kill(45 * T, "a1", "b2"), kill(46 * T, "b3", "a1"), kill(47 * T, "a3", "b3")],
    bombs: [plant(20 * T), { tick: 60 * T + 3, type: "DEFUSED", playerSteamId: "a2" }],
    ...over,
  });
  const find = (r: R) => detectHighlights({ rounds: [r], finalTeamBySteamId: finalTeam, sideAt: (x) => x }).find((h) => h.kind === "retake");
  const rt = find(round({}));
  check("retake found with everyone alive at the plant", rt?.retake?.ct === 3 && rt.retake.t === 3 && rt.players.join() === "a2,a1,a3");
  check("the clip follows who defused", rt?.steamId === "a2" && rt.defuse === 60 * T);
  check("retake marks: the team's kills after the plant and the defuse", rt?.marks.join() === [30 * T, 45 * T, 47 * T, 60 * T].join() && rt.kills === 3);
  check("retake score grows with the rivals", rt?.score === 60);
  check("no retake: Ts won", !find(round({ winner: "T" })));
  check("no retake: fewer Ts than CTs", !find(round({ kills: [...base, kill(15 * T, "a1", "b3"), kill(30 * T, "a2", "b1")] })));
  check("no retake: one CT left is a clutch", !find(round({ kills: [...base, kill(14 * T, "b1", "a3"), kill(15 * T, "b1", "a2")] })));
  check("no retake: no plant", !find(round({ bombs: [] })));
  // The same defuse closes a clutch: a2 alone at the end, no kill after it started.
  const cl = detectHighlights({
    rounds: [round({ kills: [...base, kill(30 * T, "b1", "a1"), kill(31 * T, "b1", "a3")] })],
    finalTeamBySteamId: finalTeam,
    sideAt: (x) => x,
  }).find((h) => h.kind === "clutch");
  check("a clutch won by defusing shows the defuse", cl?.steamId === "a2" && cl.defuse === 60 * T && cl.marks.join() === String(60 * T));
}
{
  // 2K: two kills in 5 s, lost rounds too; at most two a match, only when better ones are few.
  const two = (n: number, gap: number, winner: Side = "T"): R => ({
    number: n, startTick: n * 10_000, endTick: n * 10_000 + 100 * T, winner, ctScore: 0, tScore: n,
    kills: [kill(n * 10_000 + 20 * T, "a1", "b1"), kill(n * 10_000 + (20 + gap) * T, "a1", "b2")],
  });
  const run = (list: R[]) => detectHighlights({ rounds: list, finalTeamBySteamId: finalTeam, sideAt: (x) => x });
  const quick = run([two(1, 4), two(2, 1), two(3, 3), two(4, 5.5)]);
  check("2K within 5 s found in a lost round, slower ones not", quick.length === 3 && quick.every((h) => h.kind === "2k" && h.side === "CT"));
  check("two quickest 2Ks per match", pickHighlights(quick).map((h) => h.round).join() === "2,3");
  const many = [...highlights, ...highlights, ...quick];
  check("no 2Ks when there are enough better ones", !pickHighlights(many).some((h) => h.kind === "2k"));
}
check("highlights sorted best first", highlights.every((h, i) => i === 0 || highlights[i - 1].score >= h.score));
check("multiKind", multiKind(2) === null && multiKind(3) === "3k" && multiKind(4) === "4k" && multiKind(7) === "ace");
check("combined clutch + multi-kill beats either alone", highlightScore(3, 3) > highlightScore(3, null) && highlightScore(3, 3) > highlightScore(1, 3));
const short = cutSegments([{ from: 1000, to: 1000 }, { from: 1100, to: 1100 }], { startTick: 990, endTick: 1110 });
check("clip stays inside the round", short.length === 1 && short[0].from === 990 && short[0].to === 1110);

// ─── 2. Clips ──────────────────────────────────────────────

const cut: ClipSegment[] = [{ from: 1000, to: 1000 + 4 * T }, { from: 5000, to: 5000 + 6 * T }];
check("clip duration adds the segments up", clipDuration(cut) === 10);
check(
  "film time → tick, across the cut",
  tickAtTime(cut, 0) === 1000 && tickAtTime(cut, 3) === 1000 + 3 * T && tickAtTime(cut, 4) === 5000 && tickAtTime(cut, 5) === 5000 + T && tickAtTime(cut, 99) === 5000 + 6 * T
);
check(
  "tick → film time, a cut-out tick is the cut",
  timeAtTick(cut, 1000 + T) === 1 && timeAtTick(cut, 3000) === 4 && timeAtTick(cut, 5000 + T) === 5 && timeAtTick(cut, 0) === 0 && timeAtTick(cut, 99_999) === 10
);

const share = highlightClipShare(clutch!);
check("highlight share passes the schema", clipShareSchema.safeParse(share).success && share.follow === true);
check("parseClipShare round trip", isDeepStrictEqual(parseClipShare(JSON.parse(JSON.stringify(share))), JSON.parse(JSON.stringify(share))));
const long = { ...share, segments: undefined, focus: share.from };
{
  const old = { ...share, segments: undefined, players: undefined, retake: undefined, defuse: undefined };
  check("a link made before segments reads as one uncut segment", JSON.stringify(parseClipShare(old)?.segments) === JSON.stringify([{ from: share.from, to: share.to }]));
  const many = highlightClipShare(fourK!);
  check("cut clip longer than 30 s of the round passes, its span alone does not", many.to - many.from > MAX_CLIP_SECONDS * T && !!parseClipShare(many) && !parseClipShare({ ...many, segments: undefined }));
  check("schema refuses segments out of order", !parseClipShare({ ...many, segments: [...many.segments].reverse() }));
  check("schema refuses segments beyond the span", !parseClipShare({ ...many, to: many.to - 1, focus: many.from }));
  check("same clip: same kind and segments", sameClip(many, { ...many }) && !sameClip(many, { ...many, segments: many.segments.slice(1) }) && !sameClip(share, many));
}
check("schema refuses a too long clip", !clipShareSchema.safeParse({ ...long, to: share.from + MAX_CLIP_SECONDS * T + 1 }).success);
check("schema refuses an empty range", !clipShareSchema.safeParse({ ...long, to: share.from }).success);
check("schema refuses focus outside the range", !clipShareSchema.safeParse({ ...share, focus: share.to + 1 }).success);
check("schema refuses an unknown kind", !clipShareSchema.safeParse({ ...share, kind: "noscope" }).success);
check("schema caps marks", !clipShareSchema.safeParse({ ...share, marks: Array.from({ length: 11 }, (_, i) => share.from + i) }).success);
check("parseClipShare rejects junk", parseClipShare(null) === null && parseClipShare({ from: "x" }) === null);
const fShare = findingClipShare({ type: "moving_shot", tick: 5000, severity: "high", targetSteamId: "b1" }, { before: 3, after: 2 });
check(
  "finding share keeps the report's window",
  fShare.from === 5000 - 3 * T && fShare.to === 5000 + 2 * T && fShare.kind === "finding" && !fShare.follow && clipShareSchema.safeParse(fShare).success
);
check("finding share never starts below tick 0", findingClipShare({ type: "x", tick: 10, severity: "low", targetSteamId: null }, { before: 3, after: 2 }).from === 0);

const ticks = exportTicks([{ from: 1000, to: 1000 + 10 * T }], 30);
const hold = Math.round(EXPORT_HOLD_S * 30);
check("export plan: 30 fps of game time plus the hold", ticks.length === 300 + 1 + hold);
check("export plan starts at from and ends held at to", ticks[0] === 1000 && ticks.slice(-hold - 1).every((x) => x === 1000 + 10 * T));
check("export plan is non-decreasing", ticks.every((x, i) => i === 0 || x >= ticks[i - 1]));
{
  const plan = exportTicks(cut, 30);
  check("export plan skips the cut", plan.length === 300 + 1 + hold && plan.every((x) => x <= cut[0].to || x >= cut[1].from) && plan[120] === 5000);
}
check("export sizes are even (H.264) and GIF is smaller", EXPORT_SETTINGS.mp4.size % 2 === 0 && EXPORT_SETTINGS.gif.size < EXPORT_SETTINGS.mp4.size);
check(
  "file name is ASCII and readable",
  clipFileName({ map: "Mirage", round: 14, label: "Clutch 1v3 · 3K" }, "mp4") === "cs2-analyst-mirage-r14-clutch-1v3-3k.mp4" &&
    clipFileName({ map: "de_nuke", round: 2, label: "Śmierć bez wymiany" }, "gif") === "cs2-analyst-nuke-r2-smierc-bez-wymiany.gif"
);
const tpl = createT("pl");
const ten = createT("en");
check("clutch title", highlightTitle(tpl, { kind: "clutch", clutch: 3, kills: 3 }) === "Clutch 1v3 · 3K");
check("clutch ace title", highlightTitle(ten, { kind: "clutch", clutch: 5, kills: 5 }) === "Clutch 1v5 · Ace");
check("retake and 2K titles", highlightTitle(tpl, { kind: "retake", retake: { ct: 2, t: 3 } }) === "Retake 2v3" && highlightTitle(tpl, { kind: "2k" }) === "2K");
check("plain titles", highlightTitle(tpl, { kind: "4k" }) === "4K" && highlightTitle(ten, { kind: "ace" }) === "Ace");

// The replay's "Klip": a round of 100 s from tick 1000.
const ROUND = { from: 1000, to: 1000 + 100 * T };
const secs = (r: ClipSegment) => (r.to - r.from) / T;
const tenth = lastSeconds(5000.4, ROUND);
check("Klip takes the last 10 s up to now", tenth.to === 5000 && secs(tenth) === CLIP_SECONDS);
check("Klip at the start of the round is short but not empty", isDeepStrictEqual(lastSeconds(1000, ROUND), { from: 1000, to: 1000 + 3 * T }));
check("Klip past the end of the round stays inside it", isDeepStrictEqual(lastSeconds(99999, ROUND), { from: ROUND.to - 10 * T, to: ROUND.to }));
check("Klip in a round of 2 s takes all of it", isDeepStrictEqual(lastSeconds(1000, { from: 1000, to: 1128 }), { from: 1000, to: 1128 }));
check("a handle never crosses the other one", secs(moveEdge(tenth, "from", 99999, ROUND)) === 1 && secs(moveEdge(tenth, "to", 0, ROUND)) === 1);
check("a handle stops at the longest clip", secs(moveEdge(tenth, "from", 0, ROUND)) === MAX_CLIP_SECONDS && secs(moveEdge(tenth, "to", 99999, ROUND)) === MAX_CLIP_SECONDS);
check("a handle stops at the ends of the round", moveEdge({ from: 1200, to: 1700 }, "from", 0, ROUND).from === ROUND.from && moveEdge({ from: 7000, to: 7200 }, "to", 99999, ROUND).to === ROUND.to);
check("handle limits hold whole ticks", Object.values({ ...edgeLimits(tenth, "from", ROUND), ...edgeLimits(tenth, "to", ROUND) }).every(Number.isInteger));

const stand = (steamId: string, team: "CT" | "T") => ({ steamId, team }) as RoundData["frames"][number]["players"][number];
const shot = (tick: number, attackerSteamId: string, victimSteamId: string) => ({ tick, attackerSteamId, victimSteamId }) as RoundData["kills"][number];
const played: Pick<RoundData, "frames" | "kills"> = {
  frames: [{ tick: 1000, players: [stand("a1", "CT"), stand("a2", "CT"), stand("b1", "T"), stand("b2", "T")], grenades: [], bombState: null } as unknown as RoundData["frames"][number]],
  kills: [shot(4500, "a1", "b1"), shot(4600, "a1", "a2"), shot(4700, "b2", "b2"), shot(4800, "a1", "b2"), shot(9000, "b2", "a1"), shot(4810, "", "a1")],
};
check("kills of a clip: enemies in the range only", isDeepStrictEqual(killsIn(played, tenth, "a1"), [4500, 4800]) && killsIn(played, tenth, "b2").length === 0);
check("top fragger of a clip", topFragger(played, tenth) === "a1" && topFragger(played, { from: 1000, to: 1200 }) === null);
check("no frames, no kills: a clip still works", topFragger({ frames: [], kills: [] }, tenth) === null && replayClipShare({ frames: [], kills: [] }, tenth, null, []).kills === 0);

const line = (tick: number, shapes = 1): ClipDrawing => ({
  tick,
  shapes: Array.from({ length: shapes }, () => ({ type: "arrow" as const, color: "lime" as const, points: [[0, 0], [100, 100]] as [number, number][] })),
});
const pad = NOTE_WINDOW_S * T;
check("drawings of the clip: near its range, never empty ones", isDeepStrictEqual(
  drawingsIn([line(tenth.from - pad + 1), line(tenth.from - pad), line(tenth.to + pad), line(4700), line(4700, 0)], tenth).map((d) => d.tick),
  [tenth.from - pad + 1, 4700]
));
check("drawings of a clip have a limit", drawingsIn(Array.from({ length: 30 }, () => line(4700)), tenth).length === MAX_CLIP_DRAWINGS);
check("a drawing too big for a link is left out, the next one stays", isDeepStrictEqual(drawingsIn([line(4700, MAX_CLIP_SHAPES + 1), line(4701)], tenth).map((d) => d.tick), [4701]));

const cutA = replayClipShare(played, tenth, "a1", [line(4700)]);
const cutMap = replayClipShare(played, tenth, null, []);
check("replay clip of a player: schema, kills, follow", clipShareSchema.safeParse(cutA).success && cutA.kills === 2 && cutA.follow === true && drawingsFit(cutA.drawings ?? []));
check("replay clip of the whole map: schema, nobody followed", clipShareSchema.safeParse(cutMap).success && cutMap.follow === false && cutMap.marks.length === 0 && !("drawings" in cutMap));
check("replay clip survives the database", isDeepStrictEqual(parseClipShare(JSON.parse(JSON.stringify(cutA)))?.drawings, cutA.drawings));
check("another drawing = another link", sameClip(cutA, structuredClone(cutA)) && !sameClip(cutA, { ...cutA, drawings: [line(4702)] }) && !sameClip(cutA, { ...cutA, drawings: undefined }));
check("schema refuses more drawings than the limit", !clipShareSchema.safeParse({ ...cutA, drawings: Array.from({ length: MAX_CLIP_DRAWINGS + 1 }, () => line(4700)) }).success);

for (const seconds of [1, 10, 15, 16, 30]) {
  const steps = gifSettings(seconds);
  check(
    `GIF of ${seconds} s: every next step is smaller`,
    steps.length > 1 && steps.every((s, i) => i === 0 || s.size ** 2 * s.fps < steps[i - 1].size ** 2 * steps[i - 1].fps)
  );
}
check("a short GIF starts at full quality", gifSettings(10)[0].size === EXPORT_SETTINGS.gif.size && gifSettings(30)[0].size < EXPORT_SETTINGS.gif.size);

// Whose drawings leave the team.
const arrow: NoteShape = { type: "arrow", color: "lime", points: [[0, 0], [100, 100]] };
const pin: NoteShape = { type: "pin", color: "red", at: [5, 5] };
const noteOf = (id: string, tick: number, text: string, shape: NoteShape): ReplayNote => ({
  id: `${id}-${tick}`, roundNumber: 3, tick, x: 0, y: 0, text, drawing: { v: 1, shapes: [shape] }, clock: 0, shared: true,
  author: { id, name: id }, createdAt: "", canDelete: false, seen: true,
});
const film = ownClipDrawings(3, { from: 1000, to: 1640 }, {
  viewerId: "me",
  sketches: [{ round: 3, tick: 1200, shapes: [pin] }],
  notes: [noteOf("coach", 1100, "coach's words", arrow), noteOf("me", 1300, "mine", arrow), { ...noteOf("me", 1300, "round 4", arrow), roundNumber: 4 }],
});
check("clip: my sketch and my notes, never a teammate's", film.length === 2 && film[0].shapes[0].type === "pin" && film[1].text === "mine");
const storedNote = (userId: string, tick: number, text: string, shape: NoteShape): StoredNote => ({ userId, tick, x: 0, y: 0, text, drawing: { v: 1, shapes: [shape] } });
const stored = [storedNote("coach", 1100, "coach's words", arrow), storedNote("me", 1300, "mine", arrow), storedNote("coach", 1300, "same drawing", arrow)];
check("link: a teammate's note is dropped, with and without its words", ownDrawings([{ tick: 1100, shapes: [arrow], text: "coach's words" }, { tick: 1100, shapes: [arrow] }], stored, "me").length === 0);
check("link: words that are nobody's note of mine are dropped (a deleted note, made-up text)", ownDrawings([{ tick: 1200, shapes: [pin], text: "coach's words" }], stored, "me").length === 0);
const mineAndSketch: ClipDrawing[] = [{ tick: 1300, shapes: [arrow], text: "mine" }, { tick: 1200, shapes: [pin] }];
check("link: my note with its words and my sketch stay", isDeepStrictEqual(ownDrawings(mineAndSketch, stored, "me"), mineAndSketch));
check(
  "link: a sentence changed since the link was made isn't shown, neither the old nor the new one",
  isDeepStrictEqual(ownDrawings([mineAndSketch[0]], [storedNote("me", 1300, "changed later", arrow)], "me"), [{ tick: 1300, shapes: [arrow] }]) &&
    isDeepStrictEqual(ownDrawings([{ tick: 1300, shapes: [arrow] }], stored, "me"), [{ tick: 1300, shapes: [arrow] }])
);
check("old link: only drawings that are surely the author's note", isDeepStrictEqual(ownDrawings([...mineAndSketch, { tick: 1100, shapes: [arrow] }], stored.slice(1), "me", { sketches: false }), [mineAndSketch[0]]));

// The kills on a film's timeline.
const wide = { segments: [{ from: 4400, to: 5000 }, { from: 8900, to: 9100 }], marks: [] };
check("timeline of the whole map: everybody's kills in the killer's colour, no suicides or team kills, also on old links", isDeepStrictEqual(
  filmMarks(played, wide, null).sort((a, b) => a.tick - b.tick),
  [{ tick: 4500, side: "CT" }, { tick: 4800, side: "CT" }, { tick: 9000, side: "T" }]
));
check("timeline of a player: the stored marks, the defuse apart", isDeepStrictEqual(filmMarks(played, { ...wide, marks: [4500, 4900], defuse: 4900 }, "b2"), [{ tick: 4500, side: "T" }]));

// Nicks on pictures and films.
check("picture: a nick is whole or not there", drawnNick("-Ex\u2126tiC-") === "-Ex\u03a9tiC-" && drawnNick("Подсосник blick'a") === "Подсосник blick'a" && drawnNick("Dog ★") === "Dog" && drawnNick("ナイト") === null && drawnNick("D✪g") === null && drawnNick("★") === null);
check("picture: a note keeps what can be drawn", drawnText("-ExΩtiC- cofnij się 🔥 teraz") === "-ExΩtiC- cofnij się teraz");
check("picture: a long nick is cut to its room", fitNick("Dog", 21, 230) === "Dog" && nickWidth(fitNick("W".repeat(40), 21, 230), 21) <= 230);
check("kill feed: nicks are cut only when the row is full, the longer one first", isDeepStrictEqual([shareWidth(200, 60, 300), shareWidth(400, 60, 300), shareWidth(60, 400, 300), shareWidth(400, 400, 300)], [[200, 60], [240, 60], [60, 240], [150, 150]]));

// The camera of a team play.
const stageAt = (x: number, y: number) => ({ x, y });
const mateAt = (steamId: string, x: number, isAlive: boolean) => ({ steamId, name: steamId, team: "CT" as const, x, y: 500, z: 0, yaw: 0, health: 100, isAlive, weapon: "" });
const teamFrames = Array.from({ length: 200 }, (_, i) => ({ tick: i * 4, players: [mateAt("a", 250, true), mateAt("b", 750, i < 100)] }));
const groupAt = groupCamera({ data: { frames: teamFrames, kills: [], grenadeEvents: [], bombEvents: [], startTick: 0, endTick: 800 }, worldToCanvas: stageAt }, ["a", "b"]);
const inFrame = (c: { cx: number; zoom: number }, x: number) => Math.abs(x - c.cx) < 512 / c.zoom;
check("team camera: two far apart are both on the picture", inFrame(groupAt(100), 250) && inFrame(groupAt(100), 750) && groupAt(100).zoom >= GROUP_ZOOM_MIN && groupAt(100).zoom < FOLLOW_ZOOM);
check("team camera: closes in on the one left alive", Math.abs(groupAt(790).cx - 250) < 1 && groupAt(790).zoom === FOLLOW_ZOOM);
const steps = Array.from({ length: 796 }, (_, i) => Math.hypot(groupAt(i + 1).cx - groupAt(i).cx, (groupAt(i + 1).zoom - groupAt(i).zoom) * 100));
check("team camera: a death moves it smoothly", Math.max(...steps) < 5);
check("team camera: nobody known gives the whole map", groupCamera({ data: { frames: [], kills: [], grenadeEvents: [], bombEvents: [], startTick: 0, endTick: 0 }, worldToCanvas: stageAt }, ["a"])(0).zoom === 1);

// The frame that stands for a clip under a link.
const cutClip = { from: 1000, to: 3000, segments: [{ from: 1000, to: 1400 }, { from: 2600, to: 3000 }], focus: 1000, kind: "replay" as const };
const posterKills = [900, 1100, 1200, 2000, 2700].map((tick) => ({ tick, attackerSteamId: "a" }));
check("picture: the moment with the most kills, only from what plays", isDeepStrictEqual(posterOf(cutClip, posterKills, null), { tick: 1200, kills: [1100, 1200] }));
check("picture: only the clip's players count", posterOf(cutClip, [...posterKills, { tick: 2800, attackerSteamId: "z" }], ["z"]).tick === 2800);
check("picture: a drawing comes first, inside the clip", posterOf({ ...cutClip, drawings: [{ tick: 950, shapes: [pin] }] }, posterKills, null).tick === 1000);
check("picture: a drawing from a part cut out stays out of it", posterOf({ ...cutClip, drawings: [{ tick: 2000, shapes: [pin] }] }, posterKills, null).tick === 1200 && posterDrawing({ ...cutClip, drawings: [{ tick: 2000, shapes: [pin] }, { tick: 1100, shapes: [pin] }] })?.tick === 1100);
check("picture: a mistake is its own moment; without anything, the middle", posterOf({ ...cutClip, focus: 1300, kind: "finding" }, posterKills, null).tick === 1300 && posterOf(cutClip, [], null).tick === 2600);

// Recording.
const job = (signal?: AbortSignal): ExportJob => ({ format: "mp4", segments: [{ from: 0, to: 64 }], render: () => undefined, signal });
const file: ExportResult = { blob: new Blob(["x"]), ext: "webm" };
const broken = async () => { throw new Error("encoder"); };
async function recording() {
  check("recording: a broken or missing encoder hands over to the next", (await firstWorking(job(), [broken, async () => file])) === file && (await firstWorking(job(), [async () => null, async () => file])) === file);
  const failed = await firstWorking(job(), [async () => null, broken]).catch((e: Error) => e.message);
  check("recording: when none works, the reason comes out", failed === "encoder");
  const ctrl = new AbortController();
  let tried = 0;
  const stopped = await firstWorking(job(ctrl.signal), [async () => { ctrl.abort(); throw new Error("closed"); }, async () => { tried++; return file; }]).catch((e: Error) => e.name);
  check("recording: a cancel ends it, nothing else is tried", stopped === "AbortError" && tried === 0);
}

// ─── 3. Ranking ────────────────────────────────────────────

let seq = 0;
const m = (date: string, p: Partial<MatchInput["player"]> = {}): MatchInput => ({
  matchId: `m${++seq}`,
  date,
  map: "de_mirage",
  scoreCT: 13,
  scoreT: 9,
  rounds: 22,
  player: { name: "x", team: "CT", kills: 18, deaths: 15, adr: 80, hltvRating: 1.0, hsPercent: 45, firstKills: 2, clutchWins: 0, ...p },
  mech: { firstShots: 20, firstShotsMoving: 4, firstShotHits: 6, hits: 30, headHits: 12, counterStrafes: 15, counterStrafeAvgMs: 120 },
  aim: null,
  tactics: null,
  utility: null,
  findings: { high: 1, medium: 0, low: 0 },
});
const days = (n: number, p: Partial<MatchInput["player"]>, month = 9) =>
  Array.from({ length: n }, (_, i) => m(new Date(Date.UTC(2026, month, 1 + i)).toISOString(), p));

const ranking = rankPlayers(
  [
    { userId: "me", name: "Ja", isMe: true, matches: days(4, { adr: 90 }) },
    { userId: "f1", name: "Ania", isMe: false, matches: days(5, { adr: 95 }) },
    { userId: "f2", name: "Bartek", isMe: false, matches: days(3, { adr: 90 }) },
    { userId: "f3", name: "Celina", isMe: false, matches: days(2, { adr: 140 }) },
  ],
  "adr"
);
check("ranking by direction (higher ADR first)", ranking[0].userId === "f1" && ranking[0].rank === 1);
check("ties share a place", ranking[1].rank === 2 && ranking[2].rank === 2);
check("too few matches → no place, listed last", ranking[3].userId === "f3" && ranking[3].rank === null && ranking[3].matches < MIN_RANKING_MATCHES);
const lower = rankPlayers(
  [
    { userId: "a", name: "A", isMe: true, matches: days(3, {}).map((x) => ({ ...x, findings: { high: 3, medium: 0, low: 0 } })) },
    { userId: "b", name: "B", isMe: false, matches: days(3, {}) },
  ],
  "serious"
);
check("lower-is-better metric ranks the lower value first", lower[0].userId === "b");
const windowed = rankPlayers(
  [{ userId: "a", name: "A", isMe: true, matches: [...days(RANKING_WINDOW, { adr: 100 }, 9), ...days(5, { adr: 10 }, 1)] }],
  "adr"
);
check("only the latest RANKING_WINDOW matches count", windowed[0].value === 100 && windowed[0].matches === RANKING_WINDOW);
check("ranking metrics are known progress metrics", RANKING_METRICS.every((k) => !!progressMetric(k)) && isRankingMetric("adr") && !isRankingMetric("x"));

// Too few tries, no linked account, no rival: no place, and no number that looks like one.
const shots = (firstShots: number, firstShotHits: number) => ({
  firstShots, firstShotsMoving: 0, firstShotHits, hits: 30, headHits: 12, counterStrafes: 15, counterStrafeAvgMs: 120,
});
const tries = rankPlayers(
  [
    { userId: "few", name: "Few", isMe: false, matches: days(3, {}).map((x, i) => ({ ...x, mech: i === 0 ? shots(2, 2) : null })) },
    { userId: "me", name: "Me", isMe: true, matches: days(3, {}).map((x) => ({ ...x, mech: shots(20, 6) })) },
  ],
  "first_bullet"
);
check("a rate from 2 tries does not win the ranking", tries[0].userId === "me" && tries[0].rank === 1);
const percent = (perMatch: number) =>
  rankPlayers([{ userId: "a", name: "A", isMe: true, matches: days(4, {}).map((x) => ({ ...x, mech: shots(perMatch, 2) })) }], "first_bullet")[0];
check("a percentage gives a place from MIN_RANKING_TRIES tries in the window, not one fewer", percent(MIN_RANKING_TRIES / 4).state === "ranked" && percent(MIN_RANKING_TRIES / 4 - 1).state === "samples");
check("too few tries → state and no value", tries[1].state === "samples" && tries[1].value === null && tries[1].rank === null);
const oneKill = rankPlayers([{ userId: "a", name: "A", isMe: true, matches: days(3, { kills: 1, hsPercent: 100 }) }], "kill_hs");
check("HS% of 3 kills is not judged", oneKill[0].value === null && oneKill[0].state === "samples");
const partial = rankPlayers(
  [{ userId: "a", name: "A", isMe: true, matches: days(4, {}).map((x, i) => (i === 0 ? x : { ...x, findings: null })) }],
  "serious"
);
check("a scoreboard metric needs its value in enough matches", partial[0].state === "samples");
const noAccount = rankPlayers(
  [
    { userId: "me", name: "Me", isMe: true, linked: false, matches: [] },
    { userId: "f", name: "F", isMe: false, linked: false, matches: [] },
    { userId: "g", name: "G", isMe: false, linked: true, matches: [] },
  ],
  "adr"
);
const stateOf = (id: string) => noAccount.find((r) => r.userId === id)?.state;
check("without a linked account the row says so, also the player's own; linked without matches → matches", stateOf("f") === "unlinked" && stateOf("me") === "unlinked" && stateOf("g") === "matches");
check("alone in the ranking → no place 1/1", myPlace(windowed) === null && myPlace([...windowed, ...noAccount.filter((r) => !r.isMe)]) === null);

const behind = myPlace(ranking);
check("place behind: rank, field and the change needed", behind?.rank === 2 && behind.of === 3 && behind.gap?.kind === "behind" && behind.gap.to === 1 && behind.gap.delta === 5);
const three = (me: number, a: number, b: number, metricHigh = false) =>
  rankPlayers(
    ([["me", me], ["a", a], ["b", b]] as const).map(([id, v]) => ({
      userId: id, name: id, isMe: id === "me",
      matches: days(3, { adr: v }).map((x) => ({ ...x, findings: { high: metricHigh ? v : 0, medium: 0, low: 0 } })),
    })),
    metricHigh ? "serious" : "adr"
  );
const lead = myPlace(three(90, 80, 70));
check("place first: the lead over the next player", lead?.rank === 1 && lead.gap?.kind === "lead" && lead.gap.to === 2 && lead.gap.delta === 10);
check("everyone ties → no gap", myPlace(three(80, 80, 80))?.gap === null);
const lowerPlace = myPlace(three(11, 4, 22, true));
check("lower is better: the gap is a drop", lowerPlace?.rank === 2 && (lowerPlace.gap?.delta ?? 0) < 0);

const axisHigh = axisPositions(three(80, 90, 70), "higher", 20);
check("axis: better sits further right", axisHigh[0]! > axisHigh[1]! && axisHigh[1]! > axisHigh[2]! && Math.round(axisHigh[1]!) === 50);
const axisLow = axisPositions(three(11, 4, 22, true), "lower", 1.5);
check("axis flips for lower-is-better", axisLow[0]! > axisLow[1]! && axisLow[1]! > axisLow[2]!);
check("axis: ties in the middle, nobody to compare with → none", axisPositions(three(80, 80, 80), "higher", 20).every((p) => p === 50) && axisPositions(windowed, "higher", 20)[0] === null);
const close = axisPositions(three(80, 81, 79), "higher", 20);
check("axis: a small difference stays small, in the middle", close[0]! - close[2]! > 5 && close[0]! - close[2]! < 10 && Math.round(close[1]!) === 50);
const ratings = buildBoard(
  [["me", 1.35], ["a", 1.36]].map(([id, hltvRating]) => ({ userId: `${id}`, name: `${id}`, isMe: id === "me", matches: days(3, { hltvRating: Number(hltvRating) }) }))
).find((b) => b.key === "rating")!.rows.map((r) => r.pos!);
check("axis: ratings 1.36 and 1.35 stand side by side", ratings[0] > ratings[1] && ratings[0] - ratings[1] < 4);
check("axis: every ranking metric has a span; 0.30 rating, 20 pp, 20 ADR",
  RANKING_METRICS.every((k) => axisSpan(progressMetric(k)!) > 0) && axisSpan(progressMetric("rating")!) === 0.3 &&
    axisSpan(progressMetric("first_bullet")!) === 20 && axisSpan(progressMetric("adr")!) === 20);

const boardPlayers = [
  { userId: "me", name: "Me", isMe: true, matches: days(4, { adr: 90 }) },
  { userId: "f1", name: "F", isMe: false, matches: days(5, { adr: 95 }) },
];
const board = buildBoard(boardPlayers);
check("board has every ranking metric, in the picker's order", board.map((b) => b.key).join() === RANKING_METRICS.join());
check(
  "board rows equal ranking one metric at a time",
  board.every((b) => JSON.stringify(b.rows) === JSON.stringify(rankPlayers(boardPlayers, b.key).map((r, i) => ({ ...r, pos: b.rows[i].pos }))))
);

check(
  "the tries rule is shown only for metrics that have it",
  board.every((b) => b.tries === rankingTries(progressMetric(b.key)!)) && board.find((b) => b.key === "rating")?.tries === null && board.find((b) => b.key === "kill_hs")?.tries === MIN_RANKING_TRIES
);

// ─── 4. Weekly challenges ─────────────────────────────────

const week = challengeWeek(new Date("2026-10-14T12:00:00Z")); // Wednesday
check("week is its Monday (Warsaw)", week === "2026-10-12");
check("Sunday night in Warsaw is still the same week", challengeWeek(new Date("2026-10-18T21:30:00Z")) === "2026-10-12");
check("Monday 00:30 Warsaw starts a new week", challengeWeek(new Date("2026-10-18T22:30:00Z")) === "2026-10-19");
check("matches are read from before Monday 00:00 in Warsaw", weekReadFrom(week) < new Date("2026-10-11T22:00:00Z") && challengeWeek(weekReadFrom(week)) !== week);
const set = challengesForWeek(week);
check("three challenges a week", set.length === CHALLENGES_PER_WEEK);
check("from three different groups", new Set(set.map((c) => c.group)).size === CHALLENGES_PER_WEEK);
check("same week, same challenges", JSON.stringify(challengesForWeek(week)) === JSON.stringify(set));
const weeks = Array.from({ length: 12 }, (_, i) => challengesForWeek(`2026-${String(1 + i).padStart(2, "0")}-05`).map((c) => c.id).join());
check("challenges change between weeks", new Set(weeks).size > 6);
const survives = Array.from({ length: 30 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")}`).every((w) => {
  const full = challengesForWeek(w);
  return CHALLENGE_POOL.every((gone) => {
    const kept = full.filter((c) => c.metric !== gone.metric).map((c) => c.id);
    // The metric disappears while the pool still names it, or both are gone.
    const noMetric = challengesForWeek(w, CHALLENGE_POOL, (k) => k !== gone.metric);
    const noEntry = challengesForWeek(w, CHALLENGE_POOL.filter((c) => c.metric !== gone.metric));
    return (
      JSON.stringify(noMetric) === JSON.stringify(noEntry) &&
      noMetric.length === CHALLENGES_PER_WEEK &&
      noMetric.every((c) => c.metric !== gone.metric) &&
      kept.every((id) => noMetric.some((c) => c.id === id))
    );
  });
});
check("a metric that disappears changes only its own challenge", survives);
check("a challenge asks for the same number as the metric's goal", CHALLENGE_POOL.every((c) => { const d = progressMetric(c.metric); return c.target > 0 && c.target === (d?.goal ?? d?.good); }));
check("pool metrics are progress metrics", CHALLENGE_POOL.every((c) => !!progressMetric(c.metric) && c.matches >= 1));

const adrChallenge = CHALLENGE_POOL.find((c) => c.id === "adr-80")!;
const thisWeek = [
  m("2026-10-12T18:00:00Z", { adr: 85 }),
  m("2026-10-13T18:00:00Z", { adr: 70 }),
  m("2026-10-14T18:00:00Z", { adr: 92 }),
];
const lastWeek = [m("2026-10-10T18:00:00Z", { adr: 120 }), m("2026-10-09T18:00:00Z", { adr: 120 })];
const prog = evaluateChallenge(adrChallenge, [...lastWeek, ...thisWeek], week);
check("only this week's matches count", prog.done === 2 && !prog.completed && prog.best === 92);
const done = evaluateChallenge(adrChallenge, [...thisWeek, m("2026-10-15T18:00:00Z", { adr: 81 })], week);
check("completed at the needed count", done.completed && done.done === adrChallenge.matches);
const many = Array.from({ length: 30 }, (_, i) => m(new Date(Date.UTC(2026, 9, 12, 8 + i)).toISOString(), { adr: i < 3 ? 95 : 50 }));
check("every match of the week counts, not only the latest", evaluateChallenge(adrChallenge, many, week).completed);
const still = CHALLENGE_POOL.find((c) => c.id === "serious-1")!;
const lowerProg = evaluateChallenge(
  still,
  [
    { ...m("2026-10-12T18:00:00Z"), findings: { high: 0, medium: 0, low: 0 } },
    { ...m("2026-10-13T18:00:00Z"), findings: { high: 5, medium: 0, low: 0 } },
  ],
  week
);
check("lower-is-better challenge counts values at or under the target", lowerProg.done === 1 && lowerProg.best === 0);

const hsChallenge = CHALLENGE_POOL.find((c) => c.metric === "kill_hs")!;
const hs = evaluateChallenge(hsChallenge, [m("2026-10-12T18:00:00Z", { kills: 2, hsPercent: 100 }), m("2026-10-13T18:00:00Z", { kills: 18, hsPercent: 60 })], week);
check("a match with 2 kills does not count towards an HS% challenge", hs.done === 1 && hs.best === 60);
const rate = evaluateChallenge(
  { id: "t", group: "aim", metric: "first_bullet", target: 30, matches: 2 },
  [{ ...m("2026-10-12T18:00:00Z"), mech: shots(2, 2) }, { ...m("2026-10-13T18:00:00Z"), mech: shots(10, 4) }],
  week
);
check("a rate from 2 tries does not count towards a challenge", rate.done === 1 && rate.best === 40);
const oneMatch = (firstShots: number) => evaluateChallenge(CHALLENGE_POOL.find((c) => c.metric === "first_bullet")!, [{ ...m("2026-10-13T18:00:00Z"), mech: shots(firstShots, 4) }], week).done;
check("a challenge judges one match, so it still counts from 5 tries", oneMatch(5) === 1 && oneMatch(4) === 0);
check(
  "days left: Monday 7, Wednesday 5, Sunday 1",
  challengeDaysLeft(new Date("2026-10-12T10:00:00Z")) === 7 &&
    challengeDaysLeft(new Date("2026-10-14T12:00:00Z")) === 5 &&
    challengeDaysLeft(new Date("2026-10-18T21:30:00Z")) === 1
);

// ─── 4b. What a public link may read ───────────────────────

{
  const clip = { from: 1000, to: 1640, focus: 1300, kind: "replay" as const };
  const w = shareWindows({ kind: "clip", tick: 1300, clip })!;
  check("clip link: only its seconds and a sample on each side", w.length === 1 && w[0].from <= 1000 - 4 && w[0].from >= 1000 - T && w[0].to >= 1640 + 4 && w[0].to <= 1640 + T);
  const [m] = shareWindows({ kind: "moment", tick: 5000, clip: null })!;
  check("moment link: ten seconds around it", m.from <= 5000 - 5 * T - 4 && m.from > 5000 - 6 * T && m.to >= 5000 + 5 * T + 4 && m.to < 5000 + 6 * T);
  check("a link that can't be read opens nothing", shareWindows({ kind: "clip", tick: 1, clip: null }) === null && shareWindows({ kind: "moment", tick: null, clip: null }) === null && shareWindows({ kind: "odd", tick: 1, clip }) === null);
  const all = Array.from({ length: 1000 }, (_, i) => ({ tick: i * 4 }));
  const got = (asked: { from: number; to: number }, of = w) => framesInWindows(all, asked, of).map((f) => f.tick);
  const whole = got({ from: NaN, to: NaN });
  check("asking for the whole round gives the film", whole[0] === 992 && whole.at(-1) === 1648 && isDeepStrictEqual(got({ from: 0, to: 1e9 }), whole));
  check("asking for less gives less", (({ 0: a, length }) => a === 1100 && length === 26)(got({ from: 1100, to: 1200 })));
  check("asking past the film gives nothing", got({ from: 3000, to: 3999 }).length === 0);

  // Two parts with six seconds cut out between them.
  const segments = [{ from: 1000, to: 1320 }, { from: 1704, to: 2000 }];
  const two = shareWindows({ kind: "clip", tick: null, clip: { from: 1000, to: 2000, focus: 1300, kind: "3k", segments } })!;
  const parts = got({ from: NaN, to: NaN }, two);
  const cutOut = parts.filter((t) => t > 1320 && t < 1704);
  check("a cut stays cut: no positions from its middle", two.length === 2 && parts[0] === 992 && parts.at(-1) === 2008 && !cutOut.some((t) => t > 1320 + 1.5 * T && t < 1704 - 1.5 * T));
  // A film that has the whole round and one that has the link's part of it look the same.
  const run = { worldToCanvas: (x: number, y: number) => ({ x, y }) };
  const walk = (ticks: number[]) => ({ ...run, data: { kills: [], frames: ticks.map((tick) => ({ tick, players: [{ steamId: "me", isAlive: true, x: 300 + tick / 8, y: 500 + 90 * Math.sin(tick / 90), z: 0 }] })) } as unknown as RoundData });
  const [mine, theirs] = [all.map((f) => f.tick).filter((t) => t >= 992 && t <= 2008), parts].map((ticks) => groupCamera(walk(ticks), ["me"]));
  check("the camera doesn't jerk at a cut", segments.flatMap((s) => [s.from, s.from + 10, s.to - 10, s.to]).every((t) => Math.hypot(mine(t).cx - theirs(t).cx, mine(t).cy - theirs(t).cy) < 1e-6));

  const k = (tick: number) => ({ tick, attackerSteamId: "a", attackerName: "A", attackerX: 1, attackerY: 2, attackerZ: 3, victimSteamId: `v${tick}`, victimName: "V", victimX: 4, victimY: 5, victimZ: 6, weapon: "ak47", headshot: true });
  const kills = killsInWindows([k(300), k(900), k(1500), k(2000)], w);
  check("kills after the window stay out", kills.map((x) => x.tick).join() === "300,900,1500");
  check("a kill long before it is only a body", kills[0].victimX === 4 && kills[0].victimSteamId === "v300" && !kills[0].attackerSteamId && !kills[0].weapon && !kills[0].victimName && kills[0].attackerX === 0);
  check("a kill still in the film's corner keeps its killer", kills[1].attackerSteamId === "a" && kills[2].weapon === "ak47");
  const cutKills = killsInWindows([k(1200), k(1500), k(1690), k(1800), k(2100)], two);
  check("a kill that was cut out is only a body", cutKills.map((x) => (x.attackerSteamId ? x.tick : -x.tick)).join() === "1200,-1500,-1690,1800");

  const g = (type: string, throwTick: number | null, tick: number, duration: number | null = null) => ({ type, throwTick, tick, duration });
  const thrown = [
    g("SMOKE", 0, 1), // still up: 18 s
    g("SMOKE", 0, 1, 5000), // gone
    g("FLASH", 100, 200), // went off long ago
    g("HE", 1600, 1700), // in the air as the film ends
    g("HE", 1700, 1800), // thrown later
    g("MOLOTOV", null, 1660), // no throw known, lands later
  ];
  check("grenades: what the film shows, nothing thrown later", isDeepStrictEqual(grenadesInWindows(thrown, w), [thrown[0], thrown[3]]));
  const inCut = [g("FLASH", 1400, 1500), g("SMOKE", 1400, 1500), g("HE", 1690, 1750)];
  const left = grenadesInWindows(inCut, two);
  check("grenades of a cut: only what still stands after it, not where it was thrown from", isDeepStrictEqual(left, inCut.slice(1)) && !flightInWindows(inCut[1], two) && flightInWindows(inCut[2], two));
}

// ─── 4c. The picture ───────────────────────────────────────

{
  const p = (steamId: string, x: number, y: number, isAlive = true) => ({ steamId, name: steamId, team: "CT" as Side, x, y, z: 0, yaw: 0, health: 100, isAlive, weapon: "" });
  const data = (foe: [number, number]) =>
    ({ frames: [{ tick: 0, players: [p("me", 500, 500), p("foe", ...foe)] }, { tick: 64, players: [p("me", 520, 500), p("foe", ...foe)] }], kills: [] }) as unknown as RoundData;
  const see = (foe: [number, number], steamId = "me") => mistakeCamera({ data: data(foe), worldToCanvas: (x, y) => ({ x, y }), steamId, targetSteamId: "foe", focus: 64 });
  /** Is the point between the title and the bottom line, with room for a nick? */
  const inside = (c: NonNullable<ReturnType<typeof see>>, x: number, y: number) => {
    const u = (1024 / c.zoom) / 360;
    const px = (x - c.cx) / u + 180;
    const py = (y - c.cy) / u + 180;
    return px > 40 && px < 320 && py > EXPORT_INSET.top + 40 && py < 360 - EXPORT_INSET.bottom - 40;
  };
  const near = see([600, 560])!;
  const below = see([540, 900])!;
  check("a mistake's film shows the player and the enemy", inside(near, 520, 500) && inside(near, 600, 560) && inside(below, 500, 500) && inside(below, 540, 900));
  check("it looks closer when they are close", near.zoom > below.zoom && below.zoom >= 1);
  check("without the player there is nothing to hold on", see([1, 1], "nobody") === null);

  const at = (points: Array<[number, number]>, traffic: Parameters<typeof placePins>[1] = [], fits?: Parameters<typeof placePins>[2]) => {
    const spots = points.map(([x, y]) => ({ x, y }));
    return placePins(spots, traffic, fits).map((d, i) => ({ ...d, x: spots[i].x + d.dx, y: spots[i].y + d.dy }));
  };
  const pins = at([[50, 50], [50, 50], [52, 51], [200, 50]]);
  check("notes about one spot stand side by side", pins.every((a, i) => pins.every((b, j) => i === j || Math.hypot(a.x - b.x, a.y - b.y) >= 22)) && pins[0].x === 50 && pins[3].x === 200);
  // Head 21 px over the tip: a player who stands there, and one who only runs by.
  const stands = { x: 50, y: 30, r: 9, weight: 1 };
  const [aside] = at([[50, 50]], [stands, stands]);
  check("a pin keeps off a player", Math.hypot(aside.x - 50, aside.y - 21 - 30) >= 20 && Math.hypot(aside.dx, aside.dy) <= 64);
  const runsBy = [stands, ...Array.from({ length: 199 }, () => ({ x: 500, y: 500, r: 9, weight: 1 }))];
  check("it stays on its spot when somebody only runs by", at([[50, 50]], runsBy)[0].dx === 0);
  check("a pin stays on the picture", (([p]) => p.x >= 58)(at([[50, 50]], [], (x) => x >= 45)));
  // The kill feed's rows, for the nicks to keep off.
  const pen = { font: "", measureText(this: { font: string }, s: string) { return { width: s.length * 0.6 * Number(/([\d.]+)px/.exec(this.font)?.[1]) }; }, save() {}, restore() {} } as unknown as CanvasRenderingContext2D;
  const shot = (tick: number, killer = "NIGHTSOUL") => ({ tick, attackerSteamId: "me", attackerName: killer, victimSteamId: "foe", victimName: "Dog", weapon: "ak47", headshot: true });
  const round = { ...data([600, 560]), kills: [shot(1000), shot(1100)] } as unknown as RoundData;
  const kit = { displayFont: "d", monoFont: "m", weapon: () => "AK-47" };
  const room = (tick: number, size = 360) => feedCovers(pen, size, kit, round, tick);
  const under = (cs: ReturnType<typeof room>, x: number, y: number) => cs.some((c) => Math.abs(c.x - x) <= c.r && Math.abs(c.y - y) <= c.r);
  check("nicks keep off a kill's row, to its last pixel", under(room(1010), 349, 59) && under(room(1010), 230, 52) && !under(room(1010), 349, 80) && under(room(1110), 349, 80));
  check("a row's place is kept free a moment before it shows, and after four seconds it is free again", room(980).length === 0 && room(990).length > 0 && room(1000 + 4 * T + 200).length === 0);
  check("the same place in a file twice as big", JSON.stringify(room(1010, 720).map((c) => Math.round(c.x))) === JSON.stringify(room(1010).map((c) => Math.round(c.x))));
}

// ─── 4d. Matches folded on "Akcje" ─────────────────────────

{
  let raw: string | null = null;
  raw = withFold(parseFolds(raw), "m1", false);
  raw = withFold(parseFolds(raw), "m2", true);
  raw = withFold(parseFolds(raw), "m1", true);
  check("a fold is remembered, the last choice wins", parseFolds(raw).get("m1") === true && parseFolds(raw).get("m2") === true && parseFolds(raw).size === 2);
  for (let i = 0; i < 200; i++) raw = withFold(parseFolds(raw), `x${i}`, false);
  check("only the newest folds are kept", parseFolds(raw).size === MAX_FOLDS && parseFolds(raw).has("x199") && !parseFolds(raw).has("m1"));
  check("junk in the storage reads as nothing", parseFolds("{").size === 0 && parseFolds("{}").size === 0 && parseFolds('[1,["a"],["b",3]]').size === 0);
}

// ─── 5. Codes, copy, notifications ────────────────────────

const code = newFriendCode();
check("friend codes are 12 URL-safe characters", isFriendCode(code) && !isFriendCode("short") && !isFriendCode("../../etc/pa"));
check("friend invite path", friendPath(code) === `/friends/add/${code}`);

const keys = (o: object, p = ""): string[] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [`${p}${k}`] : keys(v as object, `${p}${k}.`)));
for (const ns of ["clips", "friends"] as const) {
  const a = keys(pl[ns]).sort();
  const b = keys(en[ns]).sort();
  check(`PL/EN ${ns}: same keys`, JSON.stringify(a) === JSON.stringify(b) && a.length > 15);
}
check("invite: a link that no longer works has copy, PL and EN", !!pl.friends.inviteGone && !!en.friends.inviteGone);
check("empty Akcje names the same rule for 2Ks", pl.replay2d.moments.noneBody.includes(`${DOUBLE_KILL_S} s`) && en.replay2d.moments.noneBody.includes(`${DOUBLE_KILL_S} s`));
check("nav labels", !!pl.nav.clips && !!en.nav.clips && !!pl.nav.friends && !!en.nav.friends);
check("shares label for clips", pl.shares.clip.includes("{round}") && en.shares.clip.includes("{round}"));

const req = notificationView(tpl, { type: "FRIEND_REQUEST", matchId: null, data: toNotificationData({ name: "Ania" }) });
check("friend request notification", req.body.includes("Ania") && req.url === "/friends");
const acc = notificationView(ten, { type: "FRIEND_ACCEPTED", matchId: null, data: {} });
check("friend accepted notification without a name", acc.body.includes(en.notifications.someone) && acc.url === "/friends");

const third = { round: 3, clock: "1:02", map: "Mirage", player: "Ania" };
check("replay clip title: round and clock", replayClipText(tpl, { ...third, kills: 1 }).title === "Runda 3, 1:02" && replayClipText(ten, { ...third, kills: 0, player: null }).title === "Round 3, 1:02");
check("replay clip title: kills say more than a clock", replayClipText(tpl, { ...third, kills: 3 }).title === "3K" && replayClipText(tpl, { ...third, kills: 5 }).title === pl.clips.kind.ace);
check("replay clip keys PL/EN", isDeepStrictEqual(keys(pl.replay2d.clips).sort(), keys(en.replay2d.clips).sort()));

// ─── Report ────────────────────────────────────────────────
void recording().then(() => {
  let failed = 0;
  for (const [label, ok] of checks) {
    if (!ok) failed++;
    console.log(`${ok ? "✓" : "✗"} ${label}`);
  }
  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  if (failed) process.exit(1);
});
