/**
 * The match screen's view model: every round seen from one team (the viewer's
 * when they played, else the team that finished on CT), split into halves and
 * overtimes, with the round's kills and bomb events in order. Pure, covered by
 * `npm run test:sides`.
 */
import { detectClutchesBySide } from "@/lib/utils/clutches";
import { detectMultiKills } from "@/lib/utils/multiKills";
import { createSideResolver, halfIndex, otherSide, type Side } from "@/lib/utils/sideSplit";
import { detectTradeKills } from "@/lib/utils/tradeKills";

export interface OverviewRoundInput {
  id: string;
  number: number;
  winner: string;
  winReason: string;
  endTick: number;
  ctScore: number;
  tScore: number;
  ctEquipVal: number;
  tEquipVal: number;
  buyType_CT: string;
  buyType_T: string;
  kills: {
    id: string;
    tick: number;
    attackerSteamId: string;
    attackerName: string;
    victimSteamId: string;
    victimName: string;
    weapon: string;
    headshot: boolean;
    wallbang: boolean;
    throughSmoke: boolean;
    noScope: boolean;
  }[];
  bombs: { tick: number; type: string; playerSteamId: string; site: string | null }[];
}

export interface OverviewInput {
  tickRate: number;
  players: { steamId: string; name: string; team: string }[];
  rounds: OverviewRoundInput[];
  /** The viewer's own player: "my" plays. */
  viewerId: string | null;
  /** Team the viewer belongs to, also as a coach or a teammate; left out = the team of `viewerId`. */
  ourTeam?: Side | null;
}

/** How a round ended; null when the demo holds nothing of it (a surrender). */
export type RoundEnd = "elimination" | "bomb" | "defuse" | "time" | null;

export interface Actor {
  steamId: string;
  name: string;
  /** Side in this round; null for someone outside the roster. */
  side: Side | null;
}

export type RoundEvent = { tick: number; /** After the round was decided. */ late: boolean } & (
  | {
      kind: "kill";
      /** Null for a suicide or a death to the world. */
      attacker: Actor | null;
      victim: Actor;
      weapon: string;
      headshot: boolean;
      wallbang: boolean;
      throughSmoke: boolean;
      noScope: boolean;
      /** This kill avenged a teammate killed moments before. */
      trade: boolean;
      teamKill: boolean;
    }
  | { kind: "plant" | "defuse" | "explosion"; player: Actor | null; site: string | null }
);

export interface RoundMark {
  label: string;
  steamId: string;
  name: string;
  own: boolean;
  me: boolean;
  /** Null for a multi-kill, else whether the 1vX was won. */
  won: boolean | null;
}

export interface RoundView {
  number: number;
  /** Side the team on the left of the score played. */
  side: Side;
  won: boolean;
  end: RoundEnd;
  own: { buy: string; equip: number };
  opp: { buy: string; equip: number };
  plantTick: number | null;
  events: RoundEvent[];
  /** Best first; lost 1vX last. */
  marks: RoundMark[];
}

export interface Segment {
  /** Regulation half 1 or 2, or an overtime (both its halves together). */
  kind: "half" | "overtime";
  index: number;
  /** Side of the team on the left; null for an overtime (it has both). */
  side: Side | null;
  score: [number, number];
  rounds: RoundView[];
}

export interface MatchOverview {
  /** One of the teams is the viewer's: "we" and "they" instead of neutral team names. */
  viewer: boolean;
  /** Side the team on the left finished on (`MatchPlayer.team`). */
  ownTeam: Side;
  segments: Segment[];
  /** Deaths a teammate avenged, per player. */
  tradedDeaths: Record<string, number>;
}

const END: Record<string, RoundEnd> = {
  ELIMINATION: "elimination",
  BOMB_EXPLODED: "bomb",
  BOMB_DEFUSED: "defuse",
  TIME_RAN_OUT: "time",
  TARGET_SAVED: "time",
};
const BOMB = { PLANTED: "plant", DEFUSED: "defuse", EXPLODED: "explosion" } as const;

/** Order of a round's marks: the viewer's, then the rarest play; a lost 1vX comes last. */
const markRank = (m: RoundMark, size: number) =>
  m.won === false ? -10 + size : (m.me ? 200 : 0) + (m.won == null ? size * 20 : 40 + size * 15);

export function buildMatchOverview({ tickRate, players, rounds, viewerId, ourTeam }: OverviewInput): MatchOverview {
  const teamOf = new Map(players.map((p) => [p.steamId, p.team === "T" ? "T" : "CT"] as const));
  const nameOf = new Map(players.map((p) => [p.steamId, p.name]));
  const viewerTeam = ourTeam ?? (viewerId ? teamOf.get(viewerId) : undefined);
  const ownTeam: Side = viewerTeam ?? "CT";
  const sideAt = createSideResolver(rounds);

  const actor = (steamId: string, name: string, round: number): Actor => {
    const team = teamOf.get(steamId);
    return { steamId, name: nameOf.get(steamId) ?? name, side: team ? sideAt(team, round) : null };
  };
  const isTeamKill = (k: { attackerSteamId: string; victimSteamId: string }) =>
    k.attackerSteamId === k.victimSteamId ||
    (teamOf.has(k.attackerSteamId) && teamOf.get(k.attackerSteamId) === teamOf.get(k.victimSteamId));

  const trade = detectTradeKills({
    kills: rounds.flatMap((r) => r.kills.map((k) => ({ ...k, roundId: r.id }))),
    teamBySteamId: teamOf,
    tickRate,
  });

  const marks = new Map<number, { mark: RoundMark; size: number }[]>();
  const addMark = (round: number, steamId: string, name: string, label: string, size: number, won: boolean | null) => {
    const mark = { label, steamId, name, own: teamOf.get(steamId) === ownTeam, me: steamId === viewerId, won };
    marks.set(round, [...(marks.get(round) ?? []), { mark, size }]);
  };
  const multi = detectMultiKills(rounds.map((r) => ({ number: r.number, kills: r.kills.map((k) => ({ ...k, teamKill: isTeamKill(k) })) })));
  for (const m of multi)
    addMark(m.roundNumber, m.steamId, nameOf.get(m.steamId) ?? m.playerName, m.count >= 5 ? "ACE" : `${m.count}K`, m.count, null);
  const clutches = detectClutchesBySide({
    rounds: rounds.map((r) => ({ ...r, winner: r.winner === "T" ? "T" : "CT" })),
    finalTeamBySteamId: teamOf,
    sideAt,
  });
  for (const c of clutches)
    addMark(c.roundNumber, c.clutcherSteamId, nameOf.get(c.clutcherSteamId) ?? c.clutcherSteamId, `1v${c.size}`, c.size, c.won);

  const views = [...rounds]
    .sort((a, b) => a.number - b.number)
    .map((r): RoundView => {
      const side = sideAt(ownTeam, r.number);
      const ct = { buy: r.buyType_CT, equip: r.ctEquipVal };
      const t = { buy: r.buyType_T, equip: r.tEquipVal };
      // A plant after the round was decided is the T side finishing its route, not part of the round.
      const bombs = r.bombs.filter((b) => b.type in BOMB && b.tick <= r.endTick);
      const events: RoundEvent[] = [
        ...r.kills.map((k): RoundEvent => ({
          kind: "kill",
          tick: k.tick,
          late: k.tick > r.endTick,
          attacker:
            k.attackerSteamId === k.victimSteamId || !teamOf.has(k.attackerSteamId)
              ? null
              : actor(k.attackerSteamId, k.attackerName, r.number),
          victim: actor(k.victimSteamId, k.victimName, r.number),
          weapon: k.weapon,
          headshot: k.headshot,
          wallbang: k.wallbang,
          throughSmoke: k.throughSmoke,
          noScope: k.noScope,
          trade: trade.tradeKillIds.has(k.id),
          teamKill: isTeamKill(k),
        })),
        ...bombs.map((b): RoundEvent => ({
          kind: BOMB[b.type as keyof typeof BOMB],
          tick: b.tick,
          late: false,
          player: b.type === "EXPLODED" || !nameOf.has(b.playerSteamId) ? null : actor(b.playerSteamId, "", r.number),
          site: b.site,
        })),
      ].sort((a, b) => a.tick - b.tick);
      return {
        number: r.number,
        side,
        won: r.winner === side,
        end: events.length === 0 && r.winReason === "ELIMINATION" ? null : END[r.winReason] ?? null,
        own: side === "CT" ? ct : t,
        opp: side === "CT" ? t : ct,
        plantTick: bombs.find((b) => b.type === "PLANTED")?.tick ?? null,
        events,
        marks: (marks.get(r.number) ?? [])
          .sort((a, b) => markRank(b.mark, b.size) - markRank(a.mark, a.size))
          .map((m) => m.mark),
      };
    });

  const segments: Segment[] = [];
  for (const r of views) {
    const half = halfIndex(r.number);
    const kind = half < 2 ? "half" : "overtime";
    const index = half < 2 ? half + 1 : Math.floor(half / 2);
    let seg = segments[segments.length - 1];
    if (!seg || seg.kind !== kind || seg.index !== index) {
      seg = { kind, index, side: kind === "half" ? r.side : null, score: [0, 0], rounds: [] };
      segments.push(seg);
    }
    seg.rounds.push(r);
    seg.score[r.won ? 0 : 1]++;
  }

  return {
    viewer: viewerTeam != null,
    ownTeam,
    segments,
    tradedDeaths: Object.fromEntries([...trade.perPlayer].map(([id, s]) => [id, s.deathsTraded])),
  };
}

/** The other team of the match, as stored on `MatchPlayer.team`. */
export const oppTeam = (o: Pick<MatchOverview, "ownTeam">): Side => otherSide(o.ownTeam);

/** The one mark the round axis has room for: never a lost 1vX. */
export const axisMark = (r: Pick<RoundView, "marks">): RoundMark | null => r.marks.find((m) => m.won !== false) ?? null;

/**
 * Tick each round went live, read back from findings (their `roundTime` counts
 * from it), so the kill feed shows the report's clock without decoding frames.
 * Rounds without a usable finding are missing.
 */
export function liveStartsOf(
  findings: { roundNumber: number; tick: number; roundTime: number }[],
  tickRate: number
): Map<number, number> {
  const out = new Map<number, number>();
  for (const f of findings)
    // 0 may be a clamped negative time, so it says nothing about the start.
    if (f.roundTime > 0 && !out.has(f.roundNumber)) out.set(f.roundNumber, Math.round(f.tick - f.roundTime * tickRate));
  return out;
}
