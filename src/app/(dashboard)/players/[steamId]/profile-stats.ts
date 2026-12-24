/** The profile tabs' numbers from stored rounds. Pure: `load.ts` reads the rows. */
import { detectClutchesBySide, type ClutchSize } from "@/lib/utils/clutches";
import { weaponDisplayName } from "@/lib/utils/formatters";
import { WEAPON_LABEL } from "@/lib/utils/weapons";
import { detectTradeKills } from "@/lib/utils/tradeKills";
import type { Buys, KillMatch } from "./load";

export const ratio = (num: number, den: number): number | null => (den > 0 ? num / den : num > 0 ? num : null);
export const share = (num: number, den: number): number | null => (den > 0 ? (num / den) * 100 : null);

/** Kill events also name grenades, fire and every knife skin. */
export function weaponName(code: string): string {
  if (code === "hegrenade") return "HE";
  if (code === "inferno" || code === "molotov") return "Molotov";
  if (code.startsWith("knife") || code === "bayonet") return weaponDisplayName("knife");
  return WEAPON_LABEL[code] ?? weaponDisplayName(code);
}

export interface WeaponStat {
  weapon: string;
  displayName: string;
  kills: number;
  headshots: number;
  hsPercent: number;
}

/** Kills per weapon, most used first. */
export function weaponStats(matches: KillMatch[]): WeaponStat[] {
  const acc = new Map<string, { kills: number; headshots: number }>();
  for (const m of matches) {
    for (const k of m.rounds.flatMap((r) => r.kills).filter(m.isFrag)) {
      const w = acc.get(k.weapon) ?? { kills: 0, headshots: 0 };
      w.kills++;
      if (k.headshot) w.headshots++;
      acc.set(k.weapon, w);
    }
  }
  return [...acc.entries()]
    .map(([weapon, w]) => ({ weapon, displayName: weaponName(weapon), ...w, hsPercent: share(w.headshots, w.kills) ?? 0 }))
    .sort((a, b) => b.kills - a.kills || b.headshots - a.headshots);
}

export const BUY_GROUPS = ["PISTOL", "ECO", "FORCE_BUY", "FULL_BUY"] as const;
export type BuyGroup = (typeof BUY_GROUPS)[number];
/** A weapon worth keeping, and what counts as a full buy after the save. */
const SAVED_FROM = 1500;
const FULL_FROM = 4000;

export function economyStats(matches: KillMatch[], buys: Buys, steamId: string) {
  const group = () => ({ rounds: 0, won: 0, kills: 0, deaths: 0, headshots: 0, damage: 0 });
  const groups: Record<BuyGroup, ReturnType<typeof group>> = { PISTOL: group(), ECO: group(), FORCE_BUY: group(), FULL_BUY: group() };
  const antiEco = { rounds: 0, won: 0 };
  const saves = { count: 0, paidOff: 0, equipment: 0 };
  for (const m of matches) {
    const own = m.team.get(steamId);
    m.rounds.forEach((round, i) => {
      const all = buys.get(round.id) ?? [];
      const mine = all.find((p) => p.steamId === steamId);
      if (!mine) return;
      const won = round.winner === m.sideOf(round.number);
      const frags = round.kills.filter(m.isFrag);
      const deaths = round.kills.filter((k) => k.victimSteamId === steamId).length;
      const key = mine.buyType === "HALF_BUY" ? "FORCE_BUY" : mine.buyType;
      if (key !== "UNKNOWN") {
        const g = groups[key];
        g.rounds++;
        g.won += won ? 1 : 0;
        g.kills += frags.length;
        g.headshots += frags.filter((k) => k.headshot).length;
        g.deaths += deaths;
        g.damage += mine.damage;
      }
      const enemies = all.filter((p) => m.team.get(p.steamId) !== own);
      if (mine.buyType === "FULL_BUY" && enemies.filter((p) => p.buyType === "ECO").length > enemies.length / 2) {
        antiEco.rounds++;
        antiEco.won += won ? 1 : 0;
      }
      if (!won && frags.length === 0 && deaths === 0 && mine.equipValue >= SAVED_FROM) {
        saves.count++;
        saves.equipment += mine.equipValue;
        const next = m.rounds[i + 1] && buys.get(m.rounds[i + 1].id)?.find((p) => p.steamId === steamId);
        if (next && next.equipValue >= FULL_FROM) saves.paidOff++;
      }
    });
  }
  return { groups, antiEco, saves };
}

export interface MultiKillRound {
  count: number;
  weapons: string[];
  headshots: number;
  roundNumber: number;
  tick: number;
  matchId: string;
  map: string;
  date: Date;
}

export interface ClutchRound {
  size: ClutchSize;
  won: boolean;
  roundNumber: number;
  matchId: string;
  map: string;
  date: Date;
}

export function clutchStats(matches: KillMatch[], steamId: string) {
  const bySize: Record<ClutchSize, { won: number; attempted: number }> = {
    1: { won: 0, attempted: 0 }, 2: { won: 0, attempted: 0 }, 3: { won: 0, attempted: 0 }, 4: { won: 0, attempted: 0 }, 5: { won: 0, attempted: 0 },
  };
  const rounds: ClutchRound[] = [];
  for (const m of matches) {
    const clutches = detectClutchesBySide({
      rounds: m.rounds.map((r) => ({ id: r.id, number: r.number, winner: r.winner, kills: r.kills })),
      finalTeamBySteamId: m.team,
      sideAt: m.sideAt,
    });
    for (const c of clutches) {
      if (c.clutcherSteamId !== steamId) continue;
      bySize[c.size].attempted++;
      if (c.won) bySize[c.size].won++;
      rounds.push({ size: c.size, won: c.won, roundNumber: c.roundNumber, matchId: m.id, map: m.map, date: m.date });
    }
  }
  const sum = (k: "won" | "attempted") => Object.values(bySize).reduce((s, c) => s + c[k], 0);
  return { bySize, rounds, won: sum("won"), attempted: sum("attempted") };
}

/** Rounds with 3+ kills, newest match first. */
export function multiKills(matches: KillMatch[]): MultiKillRound[] {
  return matches.flatMap((m) =>
    m.rounds.flatMap((r) => {
      const frags = r.kills.filter(m.isFrag);
      if (frags.length < 3) return [];
      return [{
        count: frags.length,
        weapons: frags.map((k) => k.weapon),
        headshots: frags.filter((k) => k.headshot).length,
        roundNumber: r.number,
        tick: frags[0].tick,
        matchId: m.id,
        map: m.map,
        date: m.date,
      }];
    })
  );
}

export function styleStats(matches: KillMatch[], steamId: string) {
  const out = { kills: 0, deaths: 0, tradeKills: 0, tradedDeaths: 0, wallbangs: 0, throughSmoke: 0, noScopes: 0 };
  let gapS = 0;
  let gaps = 0;
  for (const m of matches) {
    const kills = m.rounds.flatMap((r) => r.kills);
    const trades = detectTradeKills({ kills, teamBySteamId: m.team, tickRate: m.tickRate }).perPlayer.get(steamId);
    out.tradeKills += trades?.tradeKills ?? 0;
    out.tradedDeaths += trades?.deathsTraded ?? 0;
    out.deaths += kills.filter((k) => k.victimSteamId === steamId).length;
    for (const r of m.rounds) {
      const frags = r.kills.filter(m.isFrag);
      out.kills += frags.length;
      out.wallbangs += frags.filter((k) => k.wallbang).length;
      out.throughSmoke += frags.filter((k) => k.throughSmoke).length;
      out.noScopes += frags.filter((k) => k.noScope).length;
      for (let i = 1; i < frags.length; i++) {
        gapS += (frags[i].tick - frags[i - 1].tick) / m.tickRate;
        gaps++;
      }
    }
  }
  return { ...out, paceS: gaps > 0 ? gapS / gaps : null };
}
