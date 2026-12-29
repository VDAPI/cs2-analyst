/**
 * Pre-match scouting (S23): turns FACEIT Data API responses for the 10
 * players of a match room into player and team summaries. What they mean for
 * the match (ban, who to watch) is in insights.ts. Pure (no DB, no network).
 */
import type {
  FaceitMatchRoom,
  FaceitPlayer,
  FaceitPlayerGames,
  FaceitPlayerStats,
  FaceitStatBag,
} from "@/lib/faceit/types";
import { ACTIVE_DUTY_MAPS } from "@/lib/utils/maps";

export type Faction = "faction1" | "faction2";

/**
 * Fallback when the room does not list its veto maps (FACEIT omits them
 * before the room is configured): the CS2 Active Duty pool.
 */
export const DEFAULT_MAP_POOL = ACTIVE_DUTY_MAPS;


/** Tries and how many of them were won. */
export interface Tally {
  n: number;
  won: number;
}

/** How someone plays, from FACEIT's extended statistics (counted since 2025, so fewer matches than the rest). */
export interface PlayStyle {
  /** First duels of a round the player was in. */
  entry: Tally | null;
  /** Share of rounds the player opens, 0–1. */
  entryRate: number | null;
  /** Share of kills with a sniper rifle, 0–1. */
  sniper: number | null;
}

export interface PlayerMapStat {
  map: string;
  matches: number;
  wins: number;
  kd: number | null;
  style: PlayStyle;
}

export interface ScoutPlayer {
  playerId: string;
  /** SteamID64 from the room's roster, null when FACEIT hides it. */
  steamId: string | null;
  nickname: string;
  avatar: string | null;
  country: string | null;
  level: number | null;
  elo: number | null;
  /** FACEIT failed to answer about this player just now: "no stats" would be untrue. */
  failed: boolean;
  /** False when FACEIT returned no CS2 stats (new or private player). */
  hasStats: boolean;
  lifetime: { matches: number; winRate: number | null; kd: number | null };
  /** On every map together. */
  style: PlayStyle;
  /** Last matches, newest first. */
  recent: {
    matches: number;
    wins: number;
    kd: number | null;
    maps: Record<string, { matches: number; wins: number }>;
    /** "<match id>:<W|L>": two players with the same entry were in one team. */
    games: string[];
  };
  maps: PlayerMapStat[];
}

export interface TeamMapStat {
  map: string;
  /** Lifetime matches on the map, summed over the roster. */
  matches: number;
  wins: number;
  /** Pooled lifetime winrate, 0–1; null when nobody has played it. */
  winRate: number | null;
  /** Matches on the map among the roster's recent games. */
  recentMatches: number;
  /** Average K/D on the map over players who played it. */
  kd: number | null;
}

export interface ScoutTeam {
  faction: Faction;
  name: string;
  avatar: string | null;
  players: ScoutPlayer[];
  maps: TeamMapStat[];
  avgElo: number | null;
}

/** What the viewer's own demos say about a player on one map. */
export interface DemoScout {
  steamId: string;
  map: string;
  matches: number;
  /** The newest of those matches. */
  matchId: string;
  /** A CT round there, in that spot when they have one. */
  round: number;
  /** Most common CT setup spot, when it repeats; `at` is its middle in game units. */
  ctSpot: { place: string; rounds: number; of: number; at: [number, number, number] | null } | null;
}

/** Room states after which the map is settled; every other one, also a name we don't know, is before that. */
const SETTLED = new Set(["READY", "ONGOING", "FINISHED", "CANCELLED", "ABORTED"]);

/** The map may still be picked. */
export const mapIsOpen = (room: { status: string }) => !SETTLED.has(room.status);

/** Nothing will change in the room any more. */
export const roomIsOver = (room: { status: string }) => ["FINISHED", "CANCELLED", "ABORTED"].includes(room.status);

export interface ScoutReport {
  matchId: string;
  status: string;
  /** With FACEIT's "{lang}" in it. */
  faceitUrl: string | null;
  mapPool: string[];
  pickedMap: string | null;
  teams: [ScoutTeam, ScoutTeam];
  /** The faction the signed-in player is on, when they are in the room. */
  myFaction: Faction | null;
  fetchedAt: string;
  demos: DemoScout[];
  /** Teams in which the viewer may save a rival (owner or coach). */
  rivalTeams: { id: string; name: string }[];
  /** Saved rivals of the viewer's teams that are one of the two lineups. */
  savedRivals: { faction: Faction; teamId: string; id: string }[];
}

// ─── Input parsing ─────────────────────────────────────────

const ROOM_ID = /(?:^|[^0-9a-f])(1-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?![0-9a-f])/i;
const BARE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Match ID from what the player pasted: a room link
 * (faceit.com/pl/cs2/room/1-…/scoreboard), the "1-…" ID itself, or a bare
 * UUID. Null when nothing looks like a match.
 */
export function parseRoomInput(input: string): string | null {
  const text = input.trim();
  const m = ROOM_ID.exec(text);
  if (m) return m[1].toLowerCase();
  if (BARE_UUID.test(text)) return text.toLowerCase();
  return null;
}

const MAP_ALIASES: Record<string, string> = {
  dust2: "de_dust2",
  "dust 2": "de_dust2",
  "dust ii": "de_dust2",
};

/** "de_mirage", "Mirage", "Dust II" → "de_mirage" / "de_dust2"; null for blanks. */
export function normalizeMapName(label: string | undefined | null): string | null {
  if (!label) return null;
  const s = label.trim().toLowerCase();
  if (!s) return null;
  if (MAP_ALIASES[s]) return MAP_ALIASES[s];
  if (/^(de|cs|ar)_[a-z0-9_]+$/.test(s)) return s;
  const slug = s.replace(/[^a-z0-9]+/g, "");
  return slug ? `de_${slug}` : null;
}

/** Map pool and picked map of the room's veto. */
export function roomMaps(room: FaceitMatchRoom): { pool: string[]; picked: string | null } {
  const entities = room.voting?.map?.entities ?? [];
  const pool = [
    ...new Set(
      entities
        .map((e) => normalizeMapName(e.class_name ?? e.game_map_id ?? e.guid ?? e.name))
        .filter((m): m is string => m !== null)
    ),
  ];
  const picked = normalizeMapName(room.voting?.map?.pick?.[0]);
  return { pool: pool.length > 0 ? pool : DEFAULT_MAP_POOL, picked };
}

// ─── Player summaries ──────────────────────────────────────

function stat(bag: FaceitStatBag | undefined, ...keys: string[]): number | null {
  if (!bag) return null;
  for (const key of keys) {
    const raw = bag[key];
    if (typeof raw !== "string") continue;
    // "1,177" is a thousand and more, "1,17" a decimal comma.
    const n = Number((/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(raw) ? raw.replaceAll(",", "") : raw.replace(",", ".")).replace("%", ""));
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/** Rounds or kills behind a share: from 20 kills five with an AWP make nobody an AWPer. */
const STYLE_MIN = 200;

/** From the two sums, not from FACEIT's own rate: nobody has to guess whether that one is 0.12 or 12. */
function ratio(bag: FaceitStatBag | undefined, part: string, whole: string, min: number): number | null {
  const [a, b] = [stat(bag, part), stat(bag, whole)];
  return a !== null && b !== null && b >= min ? a / b : null;
}

function tally(bag: FaceitStatBag | undefined, count: string, wins: string): Tally | null {
  const n = stat(bag, count);
  const won = stat(bag, wins);
  return n !== null && won !== null && n > 0 ? { n, won: Math.min(won, n) } : null;
}

const playStyle = (bag: FaceitStatBag | undefined): PlayStyle => ({
  entry: tally(bag, "Total Entry Count", "Total Entry Wins"),
  entryRate: ratio(bag, "Total Entry Count", "Total Rounds with extended stats", STYLE_MIN),
  sniper: ratio(bag, "Total Sniper Kills", "Total Kills with extended stats", STYLE_MIN),
});

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function summarizePlayer(
  rosterEntry: { player_id: string; nickname: string; avatar?: string; game_skill_level?: number; game_player_id?: string },
  profile: FaceitPlayer | null,
  stats: FaceitPlayerStats | null,
  games: FaceitPlayerGames | null
): ScoutPlayer {
  const life = stats?.lifetime;
  const lifetimeMatches = stat(life, "Matches") ?? 0;

  const maps: PlayerMapStat[] = [];
  for (const seg of stats?.segments ?? []) {
    if (seg.type !== "Map") continue;
    if (seg.mode && seg.mode !== "5v5") continue;
    const map = normalizeMapName(seg.label);
    if (!map) continue;
    const matches = stat(seg.stats, "Matches") ?? 0;
    if (matches <= 0) continue;
    const wins =
      stat(seg.stats, "Wins") ?? Math.round((matches * (stat(seg.stats, "Win Rate %") ?? 0)) / 100);
    const existing = maps.find((m) => m.map === map);
    if (existing) {
      existing.matches += matches;
      existing.wins += wins;
    } else {
      maps.push({ map, matches, wins, kd: stat(seg.stats, "Average K/D Ratio", "K/D Ratio"), style: playStyle(seg.stats) });
    }
  }
  maps.sort((a, b) => b.matches - a.matches);

  const items = games?.items ?? [];
  const results: ("W" | "L")[] = [];
  const kds: number[] = [];
  const gameIds: string[] = [];
  const recentMaps: Record<string, { matches: number; wins: number }> = {};
  for (const { stats: g } of items) {
    // Wingman says nothing about a 5v5 lobby.
    if (typeof g["Game Mode"] === "string" && !g["Game Mode"].startsWith("5v5")) continue;
    const result = stat(g, "Result");
    if (result === null) continue;
    const won = result === 1;
    results.push(won ? "W" : "L");
    if (typeof g["Match Id"] === "string") gameIds.push(`${g["Match Id"]}:${won ? "W" : "L"}`);
    const kd = stat(g, "K/D Ratio");
    if (kd !== null) kds.push(kd);
    const map = normalizeMapName(typeof g.Map === "string" ? g.Map : null);
    if (map) {
      const r = (recentMaps[map] ??= { matches: 0, wins: 0 });
      r.matches++;
      if (won) r.wins++;
    }
  }

  const cs2 = profile?.games?.cs2;
  return {
    playerId: rosterEntry.player_id,
    steamId: /^7656\d{13}$/.test(rosterEntry.game_player_id ?? "") ? rosterEntry.game_player_id! : null,
    nickname: profile?.nickname ?? rosterEntry.nickname,
    avatar: profile?.avatar || rosterEntry.avatar || null,
    country: profile?.country ?? null,
    level: cs2?.skill_level ?? rosterEntry.game_skill_level ?? null,
    elo: cs2?.faceit_elo ?? null,
    failed: false,
    hasStats: lifetimeMatches > 0 || results.length > 0,
    lifetime: {
      matches: lifetimeMatches,
      winRate: stat(life, "Win Rate %"),
      kd: stat(life, "Average K/D Ratio", "K/D Ratio"),
    },
    style: playStyle(life),
    recent: {
      matches: results.length,
      wins: results.filter((r) => r === "W").length,
      kd: avg(kds),
      maps: recentMaps,
      games: gameIds,
    },
    maps,
  };
}

// ─── Team maps ─────────────────────────────────────

export function teamMapStats(players: ScoutPlayer[], pool: string[]): TeamMapStat[] {
  return pool.map((map) => {
    let matches = 0;
    let wins = 0;
    let recentMatches = 0;
    const kds: number[] = [];
    for (const p of players) {
      const life = p.maps.find((m) => m.map === map);
      if (life) {
        matches += life.matches;
        wins += life.wins;
        if (life.kd !== null) kds.push(life.kd);
      }
      const recent = p.recent.maps[map];
      if (recent) {
        recentMatches += recent.matches;
      }
    }
    return {
      map,
      matches,
      wins,
      winRate: matches > 0 ? wins / matches : null,
      recentMatches,
      kd: avg(kds),
    };
  });
}

export function buildTeam(
  faction: Faction,
  name: string,
  avatar: string | null,
  players: ScoutPlayer[],
  pool: string[]
): ScoutTeam {
  const elos = players.map((p) => p.elo).filter((e): e is number => e !== null);
  return {
    faction,
    name,
    avatar,
    players,
    maps: teamMapStats(players, pool),
    avgElo: elos.length ? Math.round(avg(elos)!) : null,
  };
}

/** The faction whose roster has the viewer, by their FACEIT account or their Steam one. */
export function factionOf(room: FaceitMatchRoom, viewer: { faceitId: string | null; steamId: string | null }): Faction | null {
  for (const f of ["faction1", "faction2"] as const) {
    if (room.teams?.[f]?.roster?.some((p) => (viewer.faceitId && p.player_id === viewer.faceitId) || (viewer.steamId && p.game_player_id === viewer.steamId))) return f;
  }
  return null;
}
