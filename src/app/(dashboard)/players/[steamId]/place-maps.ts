import { makeWorldToCanvas } from "@/lib/canvas/radar";
import type { HistoryKill, Point } from "@/lib/findings/player-history";
import { placeBalance, type PlaceEvent } from "@/lib/findings/player-places";
import { radarCrop } from "@/lib/studio/radar-crop";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import type { Side } from "@/lib/utils/sideSplit";
import type { MapRow } from "./map-rows";
import type { Num } from "./num";
import type { PlacesMapEntry } from "./places-panel";
import { weaponName } from "./profile-stats";

/** The radar files are square, this many pixels a side. */
const RADAR_PX = 1024;

interface MatchDuels {
  matchId: string;
  map: string;
  sideOf: (round: number) => Side;
  kills: HistoryKill[];
}

/** The player's kills and deaths of one map, newest match first, as places on its radar. */
export function placesOf(
  { row, marks, matches, steamId, placeOf, num, shown }: {
    row: MapRow;
    marks: { best: string | null; worst: string | null };
    matches: MatchDuels[];
    steamId: string;
    placeOf: (map: string, p: Point) => string | null;
    num: Num;
    /** Places per list; every one without it. */
    shown?: number;
  }
): PlacesMapEntry {
  const { map } = row;
  const config = radarConfigFor(map);
  const at = config ? makeWorldToCanvas(config, RADAR_PX) : null;
  const events = matches
    .filter((m) => m.map === map)
    .flatMap((m) =>
      m.kills
        .filter((k) => k.attackerSteamId !== k.victimSteamId)
        .sort((a, b) => a.roundNumber - b.roundNumber || a.tick - b.tick)
        .map((k): PlaceEvent => {
          const kill = k.attackerSteamId === steamId;
          const pos = kill ? k.attackerPos : k.victimPos;
          // Nuke and Vertigo have both floors on one picture, so the height counts.
          const p = at?.(pos.x, pos.y, pos.z) ?? { x: 0, y: 0 };
          return {
            match: m.matchId,
            round: k.roundNumber,
            tick: k.tick,
            kill,
            other: kill ? k.victimName : k.attackerName,
            weapon: weaponName(k.weapon),
            hs: k.headshot,
            x: Math.round(p.x),
            y: Math.round(p.y),
            side: m.sideOf(k.roundNumber),
            place: placeOf(map, pos),
          };
        })
    );
  return {
    map,
    name: mapDisplayName(map),
    record: `${row.wins}:${row.losses}`,
    duels: `${events.filter((e) => e.kill).length}:${events.filter((e) => !e.kill).length}`,
    rating: num(row.rating, 2),
    kd: num(row.kd, 2),
    adr: num(row.adr),
    matches: row.matches,
    won: `${num((row.wins / row.matches) * 100)}%`,
    mark: map === marks.best ? "best" : map === marks.worst ? "worst" : null,
    radar: config?.radarImage ?? null,
    crop: radarCrop(map),
    balance: placeBalance(events, shown),
  };
}
