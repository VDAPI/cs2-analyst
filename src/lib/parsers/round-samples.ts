/**
 * Player state read once a second (S28 follow-up): who is on which side, the
 * economy after buying, callout names, ranks and inventories at death. One
 * parseTicks for all of them, because every call is a full pass over the demo.
 */
import type { PlaceSample } from "@/lib/analysis/places";
import { sampleTickList } from "@/lib/replay/round-ticks";
import type { DemoParser } from "./load-parser";
import { parseTickRows } from "./load-parser";
import type { RoundBound } from "./round-bounds";

type Row = Record<string, unknown>;

/** Props by what they are for: if one read of them all fails, each group is read alone and may be missing. */
const PROP_GROUPS = [
  ["team_num", "is_alive", "current_equip_value", "balance"],
  ["X", "Y", "Z", "last_place_name"],
  ["inventory"],
  ["rank", "comp_rank_type"],
];

/** Players can buy this long into the round (mp_buytime). */
export const BUY_TIME_S = 20;

export interface SampledRound extends RoundBound {
  /** First enemy hit or kill of the round. */
  firstContactTick: number | null;
}

export interface SideEconomy {
  equipValue: number;
  money: number;
  players: number;
}

export interface RoundSample {
  /** steamId → live team_num (2 = T, 3 = CT). */
  teams: Map<string, number>;
  /** Null for a round without a freeze end. */
  economy: { CT: SideEconomy; T: SideEconomy; players: Map<string, { equipValue: number; money: number }> } | null;
}

export interface MatchSamples {
  rounds: Map<number, RoundSample>;
  /** Everyone seen alive in play; null when nobody could be read. */
  active: Set<string> | null;
  /** `${deathTick}|${steamId}` → item names held just before the death. */
  inventoryAtDeath: Map<string, string[]>;
  places: PlaceSample[];
  /** Rows with rank props (ranksFromTicks). */
  rankRows: Row[];
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);
const key = (r: Row) => `${num(r.tick)}|${String(r.steamid)}`;

/** Ticks at which a round's economy may be read: from freeze end until buying ends or the first contact. */
export function economyTicks(r: SampledRound, tickRate: number): number[] {
  if (r.freezeEndTick === null) return [];
  const last = Math.min(
    r.freezeEndTick + BUY_TIME_S * tickRate,
    r.endTick - 1,
    r.firstContactTick === null ? Infinity : r.firstContactTick - 1
  );
  const out = [r.freezeEndTick];
  for (let t = r.freezeEndTick + tickRate; t <= last; t += tickRate) out.push(t);
  if (last > out[out.length - 1]) out.push(last);
  return out;
}

/**
 * Economy of one round. Buying goes on after the freeze time, while thrown
 * grenades already lower a player's equipment value, so each side is read at
 * the second its team's equipment was worth most (the latest such second).
 */
export function readEconomy(rowsByTick: Array<Row[] | undefined>): NonNullable<RoundSample["economy"]> {
  const best: Record<2 | 3, { rows: Row[]; equip: number }> = { 2: { rows: [], equip: -1 }, 3: { rows: [], equip: -1 } };
  for (const rows of rowsByTick) {
    for (const team of [2, 3] as const) {
      const side = (rows ?? []).filter((r) => num(r.team_num) === team);
      const equip = side.reduce((s, r) => s + num(r.current_equip_value), 0);
      if (side.length > 0 && equip >= best[team].equip) best[team] = { rows: side, equip };
    }
  }
  const players = new Map<string, { equipValue: number; money: number }>();
  const side = (team: 2 | 3): SideEconomy => {
    const { rows, equip } = best[team];
    for (const r of rows) {
      players.set(String(r.steamid), { equipValue: num(r.current_equip_value), money: num(r.balance) });
    }
    return { equipValue: Math.max(0, equip), money: rows.reduce((s, r) => s + num(r.balance), 0), players: rows.length };
  };
  return { CT: side(3), T: side(2), players };
}

export function readMatchSamples(
  parser: DemoParser,
  filePath: string,
  rounds: SampledRound[],
  deaths: Array<{ tick: number; steamId: string }>,
  tickRate: number
): MatchSamples {
  const step = Math.max(1, Math.round(tickRate));
  const placeTicks = new Set(rounds.flatMap((r) => sampleTickList(r.startTick, r.endTick, step)));
  const econTicks = new Map(rounds.map((r) => [r.number, economyTicks(r, step)]));
  /** A round without a freeze end still needs its sides. */
  const sideTick = (r: SampledRound) => r.freezeEndTick ?? Math.max(r.startTick, r.endTick - 1);
  const wanted = new Set(placeTicks);
  for (const r of rounds) {
    wanted.add(sideTick(r));
    for (const t of econTicks.get(r.number)!) wanted.add(t);
  }
  // On the death tick itself the inventory is already empty.
  for (const d of deaths) wanted.add(d.tick - 1);

  const byKey = readRows(parser, filePath, [...wanted].sort((a, b) => a - b));
  const byTick = new Map<number, Row[]>();
  for (const row of byKey.values()) {
    const t = num(row.tick);
    const rows = byTick.get(t);
    if (rows) rows.push(row);
    else byTick.set(t, [row]);
  }

  const active = new Set<string>();
  const out: MatchSamples = { rounds: new Map(), active: null, inventoryAtDeath: new Map(), places: [], rankRows: [] };
  for (const r of rounds) {
    const teams = new Map<string, number>();
    for (const row of byTick.get(sideTick(r)) ?? []) {
      const team = num(row.team_num);
      if (team === 2 || team === 3) teams.set(String(row.steamid), team);
    }
    if (teams.size === 0) continue;
    const ticks = econTicks.get(r.number)!;
    out.rounds.set(r.number, { teams, economy: ticks.length > 0 ? readEconomy(ticks.map((t) => byTick.get(t))) : null });
    // Coaches stand in the spawn during freeze time only.
    for (const t of ticks.slice(1)) {
      for (const row of byTick.get(t) ?? []) if (row.is_alive === true) active.add(String(row.steamid));
    }
  }
  if (active.size > 0) out.active = active;

  for (const d of deaths) {
    const inv = byKey.get(`${d.tick - 1}|${d.steamId}`)?.inventory;
    if (Array.isArray(inv)) out.inventoryAtDeath.set(`${d.tick}|${d.steamId}`, inv.map(String));
  }
  for (const row of byKey.values()) {
    if (row.rank != null) out.rankRows.push(row);
    if (typeof row.last_place_name !== "string" || row.last_place_name === "" || !placeTicks.has(num(row.tick))) continue;
    out.places.push({ x: num(row.X), y: num(row.Y), z: num(row.Z), place: row.last_place_name });
  }
  return out;
}

function readRows(parser: DemoParser, filePath: string, ticks: number[]): Map<string, Row> {
  if (ticks.length === 0) return new Map();
  try {
    return new Map(parseTickRows(parser, filePath, PROP_GROUPS.flat(), ticks).map((r) => [key(r), r]));
  } catch (err) {
    console.warn("[round-samples] one read of every prop failed, reading them in groups:", err);
  }
  const merged = new Map<string, Row>();
  for (const props of PROP_GROUPS) {
    try {
      for (const row of parseTickRows(parser, filePath, props, ticks)) {
        const prev = merged.get(key(row));
        if (prev) Object.assign(prev, row);
        else merged.set(key(row), row);
      }
    } catch (err) {
      console.warn(`[round-samples] ${props.join(", ")} unavailable:`, err);
    }
  }
  return merged;
}
