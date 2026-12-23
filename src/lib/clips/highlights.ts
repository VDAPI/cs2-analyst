/**
 * Highlights (S25): the rounds worth a clip. A player's: won clutches and
 * multi-kills (ace, 4K, 3K, and a quick 2K). The team's: won retakes. Each
 * comes with the segments its 2D clip plays: a few seconds around every kill,
 * the waiting in between cut out. Pure, covered by `npm run test:social`.
 *
 * Sides are per round (`sideAt`, from createSideResolver): a clutch is judged
 * against the side the players actually played that round, the same way the
 * match page's clutch list is (detectClutches).
 */
import type { Side } from "@/lib/utils/sideSplit";
import { MAX_CLIP_SECONDS, clipDuration, type ClipSegment } from "./clip";

export type HighlightKind = "clutch" | "retake" | "ace" | "4k" | "3k" | "2k";

export interface HighlightKill {
  tick: number;
  attackerSteamId: string;
  victimSteamId: string;
  weapon: string;
  headshot: boolean;
}

export interface HighlightBomb {
  tick: number;
  type: string;
  playerSteamId: string;
}

export interface HighlightRound {
  number: number;
  startTick: number;
  endTick: number;
  winner: Side;
  kills: HighlightKill[];
  bombs?: HighlightBomb[];
}

export interface HighlightInput {
  rounds: HighlightRound[];
  /** Side each player finished the match on (MatchPlayer.team). */
  finalTeamBySteamId: Map<string, Side>;
  /** Side a player with that final side played in a round. */
  sideAt: (finalSide: Side, roundNumber: number) => Side;
  tickRate?: number;
}

export interface Highlight {
  /** Stable within a match: "<round>-<steamId>", "<round>-retake". */
  key: string;
  kind: HighlightKind;
  /** The player the clip follows; in a retake who defused, else its first killer. */
  steamId: string;
  /** Everyone it belongs to: the player, or the CTs alive at the plant. */
  players: string[];
  side: Side;
  round: number;
  /** Clutch size (1vN) when the round was a won clutch. */
  clutch: number | null;
  /** Players alive at the plant of a retake. */
  retake: { ct: number; t: number } | null;
  /** The player's kills in the round (the team's after the plant for a retake); team kills excluded. */
  kills: number;
  headshots: number;
  weapons: string[];
  /** What the clip plays, at most MAX_CLIP_SECONDS altogether. */
  segments: ClipSegment[];
  /** First and last tick of the segments. */
  from: number;
  to: number;
  /** Where the clip "is about" (the last mark, or the start of a clutch without kills). */
  focus: number;
  /** Kill ticks (and the defuse), marked on the clip's timeline. */
  marks: number[];
  defuse: number | null;
  /** Ranking among highlights: higher = better clip. */
  score: number;
}

/** Seconds of the clip before a kill. */
export const HIGHLIGHT_LEAD_S = 3;
/** Seconds after it. */
export const HIGHLIGHT_TAIL_S = 2.5;
/** A clutch won without a kill (bomb, time) shows this much after it started. */
const QUIET_CLUTCH_S = 15;
/** Two kills this close together are a highlight. */
export const DOUBLE_KILL_S = 5;
/** 2Ks fill a match up to this many highlights, and never more than MAX_DOUBLES. */
const FILL_TO = 6;
export const MAX_DOUBLES = 2;

/**
 * Seconds kept before and after each kill, and the longest gap left in.
 * Tried in order until the clip fits: a long one gets tighter margins
 * instead of losing kills.
 */
const CUTS = [
  { lead: HIGHLIGHT_LEAD_S, tail: HIGHLIGHT_TAIL_S, gap: 4 },
  { lead: 2.5, tail: 2, gap: 2 },
  { lead: 2, tail: 1.5, gap: 1 },
  { lead: 1.5, tail: 1, gap: 0 },
];

const MULTI_SCORE: Record<number, number> = { 3: 40, 4: 70, 5: 100 };
const CLUTCH_SCORE: Record<number, number> = { 1: 35, 2: 60, 3: 80, 4: 95, 5: 120 };

export function multiKind(kills: number): HighlightKind | null {
  if (kills >= 5) return "ace";
  if (kills === 4) return "4k";
  if (kills === 3) return "3k";
  return null;
}

export function highlightScore(kills: number, clutch: number | null): number {
  const multi = MULTI_SCORE[Math.min(5, kills)] ?? 0;
  const cl = clutch ? CLUTCH_SCORE[Math.min(5, clutch)] ?? 0 : 0;
  // A combined highlight (a 1v3 won with 3 kills) beats either alone.
  return Math.max(multi, cl) + (multi && cl ? 15 : 0) + Math.min(kills, 5);
}

type RoundTicks = Pick<HighlightRound, "startTick" | "endTick">;

/** The clip around `moments` (tick spans, in order; a kill is `from === to`), inside the round. */
export function cutSegments(moments: ClipSegment[], round: RoundTicks, tickRate = 64): ClipSegment[] {
  let out: ClipSegment[] = [];
  for (const { lead, tail, gap } of CUTS) {
    out = [];
    for (const m of moments) {
      const from = Math.max(round.startTick, Math.round(m.from - lead * tickRate));
      const to = Math.max(from + 1, Math.min(round.endTick, Math.round(m.to + tail * tickRate)));
      const last = out[out.length - 1];
      if (last && from <= last.to + gap * tickRate) last.to = Math.max(last.to, to);
      else out.push({ from, to });
    }
    if (clipDuration(out, tickRate) <= MAX_CLIP_SECONDS) return out;
  }
  // Only a round with more kills than two teams have players gets here: keep the end.
  while (out.length > 1 && clipDuration(out, tickRate) > MAX_CLIP_SECONDS) out.shift();
  out[0].from = Math.max(out[0].from, out[0].to - MAX_CLIP_SECONDS * tickRate);
  return out;
}

interface RoundClutch {
  steamId: string;
  side: Side;
  size: number;
  startTick: number;
}

/** The first moment one side is down to one player while the other still has someone (mirrors detectClutches). */
function clutchOf(round: HighlightRound, sideOf: Map<string, Side>): RoundClutch | null {
  const alive: Record<Side, Set<string>> = { CT: new Set(), T: new Set() };
  for (const [id, side] of sideOf) alive[side].add(id);
  for (const k of round.kills) {
    const v = sideOf.get(k.victimSteamId);
    if (v) alive[v].delete(k.victimSteamId);
    const ct = alive.CT.size;
    const t = alive.T.size;
    if (ct === 1 && t >= 1) return { steamId: [...alive.CT][0], side: "CT", size: t, startTick: k.tick };
    if (t === 1 && ct >= 1) return { steamId: [...alive.T][0], side: "T", size: ct, startTick: k.tick };
  }
  return null;
}

interface RoundView {
  round: HighlightRound;
  tickRate: number;
  sideOf: Map<string, Side>;
  /** Kills of the enemy before the round end, in order: exit frags, team kills and falls are no frags. */
  frags: HighlightKill[];
  /** Tick of the defuse and who did it. */
  defuse: { tick: number; steamId: string } | null;
}

const last = <T>(list: T[]): T => list[list.length - 1];

function build(
  { round, tickRate, sideOf, defuse }: RoundView,
  h: Pick<Highlight, "key" | "kind" | "steamId" | "players" | "clutch" | "retake" | "score">,
  frags: HighlightKill[],
  opts: { withDefuse: boolean; quietFrom?: number }
): Highlight {
  const defused = opts.withDefuse && defuse ? defuse.tick : null;
  const marks = frags.map((k) => k.tick);
  if (defused != null) marks.push(defused);
  const moments = marks.map((t) => ({ from: t, to: t }));
  if (opts.quietFrom != null) moments.push({ from: opts.quietFrom, to: opts.quietFrom + QUIET_CLUTCH_S * tickRate });
  moments.sort((a, b) => a.from - b.from);
  const segments = cutSegments(moments, round, tickRate);
  const from = segments[0].from;
  const to = last(segments).to;
  return {
    ...h,
    side: sideOf.get(h.steamId) ?? "CT",
    round: round.number,
    kills: frags.length,
    headshots: frags.filter((k) => k.headshot).length,
    weapons: frags.map((k) => k.weapon),
    segments,
    from,
    to,
    focus: Math.min(to, Math.max(from, opts.quietFrom ?? last(marks) ?? from)),
    marks,
    defuse: defused,
  };
}

function playerHighlights(view: RoundView): Highlight[] {
  const { round, frags, defuse, tickRate, sideOf } = view;
  const clutch = clutchOf(round, sideOf);
  const won = clutch && clutch.side === round.winner ? clutch : null;
  const ids = new Set(frags.map((k) => k.attackerSteamId));
  if (won) ids.add(won.steamId);

  const out: Highlight[] = [];
  for (const steamId of ids) {
    const kills = frags.filter((k) => k.attackerSteamId === steamId);
    const isClutch = won?.steamId === steamId;
    const base = { key: `${round.number}-${steamId}`, steamId, players: [steamId], retake: null };
    const multi = multiKind(kills.length);
    if (isClutch) {
      const defused = defuse?.steamId === steamId;
      const quiet = !defused && !kills.some((k) => k.tick >= won.startTick);
      out.push(
        build(view, { ...base, kind: "clutch", clutch: won.size, score: highlightScore(kills.length, won.size) }, kills, {
          withDefuse: defused,
          quietFrom: quiet ? won.startTick : undefined,
        })
      );
    } else if (multi) {
      out.push(build(view, { ...base, kind: multi, clutch: null, score: highlightScore(kills.length, null) }, kills, { withDefuse: false }));
    } else if (kills.length === 2) {
      const gap = (kills[1].tick - kills[0].tick) / tickRate;
      // Below any other highlight; the quicker the better.
      if (gap <= DOUBLE_KILL_S) {
        out.push(build(view, { ...base, kind: "2k", clutch: null, score: 20 + DOUBLE_KILL_S - gap }, kills, { withDefuse: false }));
      }
    }
  }
  return out;
}

/** A round won after the plant by at least two CTs against as many or more Ts. */
function retakeHighlight(view: RoundView): Highlight | null {
  const { round, sideOf, frags, defuse } = view;
  const plant = round.bombs?.find((b) => b.type === "PLANTED" && b.tick < round.endTick);
  if (!plant || round.winner !== "CT") return null;
  const dead = new Set(round.kills.filter((k) => k.tick <= plant.tick).map((k) => k.victimSteamId));
  const alive = (side: Side) => [...sideOf].filter(([id, s]) => s === side && !dead.has(id)).map(([id]) => id).slice(0, 5);
  const ct = alive("CT");
  const t = alive("T").length;
  if (ct.length < 2 || t < ct.length) return null;
  const kills = frags.filter((k) => k.tick > plant.tick && ct.includes(k.attackerSteamId));
  if (kills.length === 0 && !defuse) return null;
  const hero = defuse && ct.includes(defuse.steamId) ? defuse.steamId : kills[0]?.attackerSteamId ?? ct[0];
  return build(
    view,
    {
      key: `${round.number}-retake`,
      kind: "retake",
      steamId: hero,
      players: [hero, ...ct.filter((id) => id !== hero)],
      clutch: null,
      retake: { ct: ct.length, t },
      score: 30 + 10 * t,
    },
    kills,
    { withDefuse: true }
  );
}

/** Every highlight of a match, best first. 2Ks included: `pickHighlights` keeps the few worth showing. */
export function detectHighlights({ rounds, finalTeamBySteamId, sideAt, tickRate = 64 }: HighlightInput): Highlight[] {
  const out: Highlight[] = [];
  for (const raw of rounds) {
    if (raw.endTick <= raw.startTick) continue;
    const round = { ...raw, kills: [...raw.kills].sort((a, b) => a.tick - b.tick) };
    const sideOf = new Map<string, Side>();
    for (const [id, final] of finalTeamBySteamId) sideOf.set(id, sideAt(final, round.number));
    const frags = round.kills.filter((k) => {
      const a = sideOf.get(k.attackerSteamId);
      const v = sideOf.get(k.victimSteamId);
      return k.tick <= round.endTick && !!a && !!v && a !== v;
    });
    const defused = round.bombs?.find((b) => b.type === "DEFUSED");
    const view: RoundView = {
      round,
      tickRate,
      sideOf,
      frags,
      // The event can come a few ticks after the round end it caused.
      defuse: defused ? { tick: Math.min(defused.tick, round.endTick), steamId: defused.playerSteamId } : null,
    };
    out.push(...playerHighlights(view));
    const retake = retakeHighlight(view);
    if (retake) out.push(retake);
  }
  return out.sort((a, b) => b.score - a.score || a.round - b.round);
}

/**
 * The highlights of one match worth listing: all but the 2Ks, and at most two
 * of those when the match is short of better ones. Call it after narrowing
 * down to a team or a player, so the limit counts what is shown.
 */
export function pickHighlights(highlights: Highlight[]): Highlight[] {
  const strong = highlights.filter((h) => h.kind !== "2k");
  const doubles = highlights
    .filter((h) => h.kind === "2k")
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(0, Math.min(MAX_DOUBLES, FILL_TO - strong.length)));
  return [...strong, ...doubles].sort((a, b) => b.score - a.score || a.round - b.round);
}
