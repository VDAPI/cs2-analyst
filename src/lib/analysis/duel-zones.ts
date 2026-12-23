/**
 * Duels per map position (/heatmaps): from where a lineup wins its duels, where
 * it dies and from where it gets hit. One event = one kill; the name of a
 * position comes from the callouts and drawn zones (`withZones`), never from
 * the picture. Pure module, safe for the browser, covered by
 * `npm run test:heatmaps`.
 */
import { wilsonLow } from "@/lib/team/wilson";

export type Side = "CT" | "T";

/** Duels a position needs before it is called better or worse than the average. */
export const MIN_DUELS = 10;
/** A whole region needs more: several are judged at once, so one always stands out by chance. */
export const MIN_REGION_DUELS = 20;
/** Matches a map's screen starts with. */
export const DEFAULT_MATCHES = 10;

export type ZoneVerdict = "good" | "bad" | null;

/**
 * Better or worse than `mean` (share of duels won): only from MIN_DUELS duels
 * and when the whole 90% range (Wilson) lies on one side of it. The one rule
 * for colouring a position anywhere in the app.
 */
export function zoneVerdict(wins: number, losses: number, mean: number): ZoneVerdict {
  const of = wins + losses;
  if (of < MIN_DUELS) return null;
  if (wilsonLow(wins, of) > mean) return "good";
  if (wilsonLow(losses, of) > 1 - mean) return "bad";
  return null;
}

export const winShare = (wins: number, losses: number) => (wins + losses > 0 ? wins / (wins + losses) : 0);

/** Grenades and fire: no duel over a position (Kill.weapon, normalised). */
export const isUtilityKill = (weapon: string | null | undefined) =>
  /hegrenade|inferno|molotov|incendiary|incgrenade|flashbang|smokegrenade|decoy/i.test(weapon ?? "");

/**
 * "duel": an enemy killed with a gun or a knife. "utility": an enemy killed by
 * a grenade or fire. "other": the bomb, a fall, a suicide or a team kill.
 */
export type HeatKind = "duel" | "utility" | "other";

export interface HeatEnd {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Position name; null off every known one. */
  place: string | null;
}

export interface HeatEvent {
  match: string;
  round: number;
  tick: number;
  kind: HeatKind;
  /** The victim's team, by the side it finished the match on, and its side in this round. */
  team: Side;
  side: Side;
  by: HeatEnd;
  victim: HeatEnd;
  weapon: string;
  hs: boolean;
  /** A teammate killed the killer within the trade window. */
  traded: boolean;
}

export interface KillRow {
  round: number;
  tick: number;
  attackerSteamId: string;
  victimSteamId: string;
  weapon: string;
  headshot: boolean;
  attackerPosX: number;
  attackerPosY: number;
  attackerPosZ: number;
  victimPosX: number;
  victimPosY: number;
  victimPosZ: number;
}

interface MatchKills {
  match: string;
  kills: KillRow[];
  /** End-of-match side per SteamID. */
  teamOf: ReadonlyMap<string, Side>;
  /** Side of a team (by its end-of-match side) in a round: `createSideResolver`. */
  sideAt: (finalSide: Side, round: number) => Side;
  placeOf: (p: { x: number; y: number; z: number }) => string | null;
  tradeTicks: number;
}

/** A match's kills as events; kills of somebody missing from the scoreboard are left out. */
export function heatEvents({ match, kills, teamOf, sideAt, placeOf, tradeTicks }: MatchKills): HeatEvent[] {
  const end = (id: string, x: number, y: number, z: number): HeatEnd => ({
    id,
    x: Math.round(x),
    y: Math.round(y),
    z: Math.round(z),
    place: placeOf({ x, y, z }),
  });
  return kills.flatMap((k) => {
    const team = teamOf.get(k.victimSteamId);
    if (!team) return [];
    const by = teamOf.get(k.attackerSteamId);
    const enemy = by !== undefined && by !== team;
    const kind: HeatKind = !enemy ? "other" : isUtilityKill(k.weapon) ? "utility" : "duel";
    const traded =
      enemy &&
      kills.some(
        (o) =>
          o.round === k.round &&
          o.victimSteamId === k.attackerSteamId &&
          o.tick >= k.tick &&
          o.tick - k.tick <= tradeTicks &&
          o.attackerSteamId !== k.victimSteamId &&
          teamOf.get(o.attackerSteamId) === team
      );
    return [
      {
        match,
        round: k.round,
        tick: k.tick,
        kind,
        team,
        side: sideAt(team, k.round),
        by: end(k.attackerSteamId, k.attackerPosX, k.attackerPosY, k.attackerPosZ),
        victim: end(k.victimSteamId, k.victimPosX, k.victimPosY, k.victimPosZ),
        weapon: k.weapon,
        hs: k.headshot,
        traded,
      },
    ];
  });
}

export interface HeatFilter {
  /** End-of-match side of the lineup we look at, per match; a match without it is skipped. */
  focus: ReadonlyMap<string, Side>;
  /** The lineup's side in the round, null = both. */
  side: Side | null;
  player: string | null;
}

const other = (s: Side): Side => (s === "CT" ? "T" : "CT");

/** What an event is for the lineup: a loss of its player, a win over a rival, or nothing under this filter. */
export function outcomeOf(e: HeatEvent, { focus, side, player }: HeatFilter): "win" | "loss" | null {
  const ours = focus.get(e.match);
  if (!ours) return null;
  const loss = e.team === ours;
  if (side && (loss ? e.side : other(e.side)) !== side) return null;
  if (player && (loss ? e.victim.id : e.by.id) !== player) return null;
  return loss ? "loss" : "win";
}

export interface ZoneBalance {
  /** null = off every named position. */
  place: string | null;
  wins: number;
  losses: number;
  verdict: ZoneVerdict;
}

export interface Balance {
  zones: ZoneBalance[];
  wins: number;
  losses: number;
  /** Share of duels won under the same filter: what a position is compared with. */
  mean: number;
  /** Lost duels a teammate traded. */
  traded: number;
}

/** Duels won and lost per position of the lineup's player. */
export function zoneBalance(events: readonly HeatEvent[], filter: HeatFilter): Balance {
  const acc = new Map<string | null, { wins: number; losses: number }>();
  let wins = 0;
  let losses = 0;
  let traded = 0;
  for (const e of events) {
    if (e.kind !== "duel") continue;
    const outcome = outcomeOf(e, filter);
    if (!outcome) continue;
    const place = outcome === "win" ? e.by.place : e.victim.place;
    const z = acc.get(place) ?? { wins: 0, losses: 0 };
    acc.set(place, z);
    if (outcome === "win") {
      z.wins++;
      wins++;
    } else {
      z.losses++;
      losses++;
      if (e.traded) traded++;
    }
  }
  const mean = winShare(wins, losses);
  const zones = [...acc].map(([place, z]) => ({ place, ...z, verdict: place === null ? null : zoneVerdict(z.wins, z.losses, mean) }));
  return { zones, wins, losses, mean, traded };
}

/** A part of the map (`placeRegions`): a bombsite's side, mid, Nuke's own ones, or none of them. */
export type Region = "A" | "B" | "mid" | "ramp" | "outside" | "lobby" | "rest";
const REGIONS: readonly Region[] = ["A", "B", "mid", "ramp", "outside", "lobby", "rest"];

export interface RegionBalance extends Omit<ZoneBalance, "place"> {
  region: Region;
  /** Its positions; duels off every position are in "rest". */
  zones: ZoneBalance[];
}

/** The same rule as for a position, from MIN_REGION_DUELS duels. */
export const regionVerdict = (wins: number, losses: number, mean: number): ZoneVerdict =>
  wins + losses < MIN_REGION_DUELS ? null : zoneVerdict(wins, losses, mean);

/**
 * The same duels summed per part of the map; every position is in exactly one.
 * Worst first, like the positions; the ones too small to judge keep a fixed
 * order after them, and the rest is always last.
 */
export function regionBalance({ zones, mean }: Pick<Balance, "zones" | "mean">, regions: Readonly<Record<string, Region>>): RegionBalance[] {
  const rank = (r: RegionBalance) => (r.region === "rest" ? 2 : r.wins + r.losses < MIN_REGION_DUELS ? 1 : 0);
  return REGIONS.flatMap((region): RegionBalance[] => {
    const own = zones.filter((z) => ((z.place !== null && regions[z.place]) || "rest") === region);
    const wins = own.reduce((n, z) => n + z.wins, 0);
    const losses = own.reduce((n, z) => n + z.losses, 0);
    // One position is the region: the same duels can't have two verdicts.
    return own.length > 0 ? [{ region, zones: own, wins, losses, verdict: own.length === 1 ? own[0].verdict : regionVerdict(wins, losses, mean) }] : [];
  }).sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? winShare(a.wins, a.losses) - winShare(b.wins, b.losses) : 0));
}

/** The only position of a region that is no more than that position; null when there are more, or none with a name. */
export const onlyZone = (r: RegionBalance): (ZoneBalance & { place: string }) | null => {
  const [z] = r.zones;
  return r.zones.length === 1 && z.place !== null ? { ...z, place: z.place } : null;
};

/**
 * Does a region's colour say something its positions don't? When its busiest
 * position has the same one, an outline around both only repeats it, and next
 * to a third red position it can't be told whose it is.
 */
export function regionAdds({ region, verdict, zones }: RegionBalance): boolean {
  const busiest = zones.reduce((a, b) => (b.wins + b.losses > a.wins + a.losses ? b : a));
  return region !== "rest" && verdict !== null && busiest.verdict !== verdict;
}

/** Enough duels to read a share: worst first. Too few: the biggest net loss first, numbers only. */
export function rankZones(zones: readonly ZoneBalance[]): { enough: ZoneBalance[]; few: ZoneBalance[] } {
  const n = (z: ZoneBalance) => z.wins + z.losses;
  const named = zones.filter((z) => z.place !== null);
  return {
    enough: named.filter((z) => n(z) >= MIN_DUELS).sort((a, b) => winShare(a.wins, a.losses) - winShare(b.wins, b.losses) || n(b) - n(a)),
    few: named.filter((z) => n(z) < MIN_DUELS).sort((a, b) => b.losses - b.wins - (a.losses - a.wins) || n(b) - n(a)),
  };
}

export interface ZoneDetail {
  wins: number;
  losses: number;
  /** Deaths there in duels, newest match first, in round order. */
  deaths: HeatEvent[];
  /** How many of them a teammate traded. */
  traded: number;
  players: Array<{ id: string; wins: number; losses: number; traded: number }>;
  /** Where the killers stood: deaths in this position, and anywhere on the map. */
  from: Array<{ place: string | null; here: number; everywhere: number }>;
}

/** Why a position is lost: who dies there, from where, and was it traded. */
export function zoneDetail(events: readonly HeatEvent[], filter: HeatFilter, place: string): ZoneDetail {
  const players = new Map<string, ZoneDetail["players"][number]>();
  const from = new Map<string | null, { here: number; everywhere: number }>();
  const deaths: HeatEvent[] = [];
  let wins = 0;
  const player = (id: string) => {
    const p = players.get(id) ?? { id, wins: 0, losses: 0, traded: 0 };
    players.set(id, p);
    return p;
  };
  for (const e of events) {
    if (e.kind !== "duel") continue;
    const outcome = outcomeOf(e, filter);
    if (outcome === "win" && e.by.place === place) {
      wins++;
      player(e.by.id).wins++;
    }
    if (outcome !== "loss") continue;
    const src = from.get(e.by.place) ?? { here: 0, everywhere: 0 };
    from.set(e.by.place, src);
    src.everywhere++;
    if (e.victim.place !== place) continue;
    src.here++;
    deaths.push(e);
    const p = player(e.victim.id);
    p.losses++;
    if (e.traded) p.traded++;
  }
  const order = [...filter.focus.keys()];
  deaths.sort((a, b) => order.indexOf(a.match) - order.indexOf(b.match) || a.tick - b.tick);
  return {
    wins,
    losses: deaths.length,
    deaths,
    traded: deaths.filter((d) => d.traded).length,
    players: [...players.values()].sort((a, b) => b.losses - a.losses || a.wins - b.wins),
    from: [...from]
      .map(([p, n]) => ({ place: p, ...n }))
      .filter((f) => f.here > 0)
      .sort((a, b) => b.here - a.here || b.everywhere - a.everywhere),
  };
}

/** One dot of the "Punkty" view: the killer's place for a kill, the victim's for a death. */
export interface HeatPoint {
  event: HeatEvent;
  at: HeatEnd;
  /** Side of the player the dot stands for. */
  side: Side;
}

/**
 * Kills (grenades included, never team kills) or deaths (all of them) as
 * points. `focus` null = both lineups at once.
 */
export function heatPoints(
  events: readonly HeatEvent[],
  type: "kills" | "deaths",
  { focus, side, player }: Omit<HeatFilter, "focus"> & { focus: HeatFilter["focus"] | null }
): HeatPoint[] {
  return events.flatMap((event) => {
    if (type === "kills" && event.kind === "other") return [];
    const at = type === "kills" ? event.by : event.victim;
    const own = type === "kills" ? other(event.side) : event.side;
    if (side && own !== side) return [];
    if (player && at.id !== player) return [];
    if (focus) {
      const team = type === "kills" ? other(event.team) : event.team;
      if (focus.get(event.match) !== team) return [];
    }
    return [{ event, at, side: own }];
  });
}
