/** Maps a tactic board can use: every map with a radar config (S17). */
import type { RadarConfig } from "@/lib/canvas/radar";
import { MAP_CONFIGS, radarConfigFor } from "@/lib/utils/maps";

export interface BoardMap {
  name: string;
  displayName: string;
  radar: RadarConfig;
}

export function boardMaps(): BoardMap[] {
  return Object.values(MAP_CONFIGS).map((c) => ({
    name: c.name,
    displayName: c.displayName,
    radar: radarConfigFor(c.name)!,
  }));
}
