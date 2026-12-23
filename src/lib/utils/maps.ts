import type { MapConfig } from "@/types";
import { floorOrigin, type RadarConfig } from "@/lib/canvas/radar";
import layouts from "./radar-layout.json";

type GameRadar = Omit<MapConfig, "lower" | "content"> & { lowerBelow?: number };

/**
 * The game's own radar numbers for converting world positions to pixels of
 * the 1024 px pictures in the game files (public/maps/*_radar.png). The app
 * draws cropped pictures: use MAP_CONFIGS below, never these.
 *
 * Values sourced from CS2 map .txt files in:
 * steamapps/common/Counter-Strike Global Offensive/game/csgo/resource/overviews/
 *
 * Formula:  pixelX = (gameX - posX) / scale
 *           pixelY = (posY - gameY) / scale
 */
const GAME_RADARS: Record<string, GameRadar> = {
  de_dust2: {
    name: "de_dust2",
    displayName: "Dust II",
    radarImage: "/maps/de_dust2_radar.webp",
    posX: -2476,
    posY: 3239,
    scale: 4.4,
    width: 1024,
    height: 1024,
  },
  de_mirage: {
    name: "de_mirage",
    displayName: "Mirage",
    radarImage: "/maps/de_mirage_radar.webp",
    posX: -3230,
    posY: 1713,
    scale: 5.0,
    width: 1024,
    height: 1024,
  },
  de_inferno: {
    name: "de_inferno",
    displayName: "Inferno",
    radarImage: "/maps/de_inferno_radar.webp",
    posX: -2087,
    posY: 3870,
    scale: 4.9,
    width: 1024,
    height: 1024,
  },
  de_nuke: {
    name: "de_nuke",
    displayName: "Nuke",
    radarImage: "/maps/de_nuke_radar.webp",
    lowerBelow: -495,
    posX: -3453,
    posY: 2887,
    scale: 7.0,
    width: 1024,
    height: 1024,
  },
  de_overpass: {
    name: "de_overpass",
    displayName: "Overpass",
    radarImage: "/maps/de_overpass_radar.webp",
    posX: -4831,
    posY: 1781,
    scale: 5.2,
    width: 1024,
    height: 1024,
  },
  de_vertigo: {
    name: "de_vertigo",
    displayName: "Vertigo",
    radarImage: "/maps/de_vertigo_radar.webp",
    lowerBelow: 11700,
    posX: -3168,
    posY: 1762,
    scale: 4.0,
    width: 1024,
    height: 1024,
  },
  de_anubis: {
    name: "de_anubis",
    displayName: "Anubis",
    radarImage: "/maps/de_anubis_radar.webp",
    posX: -2796,
    posY: 3328,
    scale: 5.22,
    width: 1024,
    height: 1024,
  },
  de_ancient: {
    name: "de_ancient",
    displayName: "Ancient",
    radarImage: "/maps/de_ancient_radar.webp",
    posX: -2953,
    posY: 2164,
    scale: 5.0,
    width: 1024,
    height: 1024,
  },
  de_train: {
    name: "de_train",
    displayName: "Train",
    radarImage: "/maps/de_train_radar.webp",
    lowerBelow: -50,
    posX: -2308,
    posY: 2078,
    scale: 4.082077,
    width: 1024,
    height: 1024,
  },
  de_cache: {
    name: "de_cache",
    displayName: "Cache",
    radarImage: "/maps/de_cache_radar.webp",
    posX: -2000,
    posY: 3250,
    scale: 5.5,
    width: 1024,
    height: 1024,
  },
};

/** How scripts/build-radars.py laid a map out on its picture: out = game pixel * k + offset. */
interface RadarLayout {
  k: number;
  upper: number[];
  /** Box around everything drawn: x0, y0, x1, y1. */
  content: number[];
  /** Offset and box of a lower floor drawn next to the upper one. */
  lower?: number[];
  lowerBox?: number[];
}
const LAYOUTS: Record<string, RadarLayout | undefined> = layouts;

function withLayout({ lowerBelow, ...game }: GameRadar): MapConfig {
  const l = LAYOUTS[game.name];
  if (!l) throw new Error(`${game.name}: no radar layout, run npm run maps:webp`);
  const scale = game.scale / l.k;
  const origin = ([dx, dy]: number[]) => ({ posX: game.posX - dx * scale, posY: game.posY + dy * scale });
  return {
    ...game,
    ...origin(l.upper),
    scale,
    content: { x: l.content[0], y: l.content[1], w: l.content[2] - l.content[0], h: l.content[3] - l.content[1] },
    ...(lowerBelow != null && {
      lower:
        l.lower && l.lowerBox
          ? {
              below: lowerBelow,
              ...origin(l.lower),
              box: { x: l.lowerBox[0], y: l.lowerBox[1], w: l.lowerBox[2] - l.lowerBox[0], h: l.lowerBox[3] - l.lowerBox[1] },
            }
          : { below: lowerBelow, radarImage: `/maps/${game.name}_lower_radar.webp` },
    }),
  };
}

/**
 * Every map's radar as the app draws it: posX / posY / scale fit the cropped
 * picture, and `lower` says where the second floor is.
 */
export const MAP_CONFIGS: Record<string, MapConfig> = Object.fromEntries(
  Object.entries(GAME_RADARS).map(([name, game]) => [name, withLayout(game)])
);

/**
 * A point saved as a fraction of the game's uncropped radar (tactic boards
 * before version 2) as a fraction of the picture the app draws now.
 */
export function fromFullRadar(mapName: string, x: number, y: number): { x: number; y: number } {
  const l = LAYOUTS[getMapConfig(mapName)?.name ?? ""];
  if (!l) return { x, y };
  return { x: x * l.k + l.upper[0] / 1024, y: y * l.k + l.upper[1] / 1024 };
}

/** The tournament (Active Duty) pool. Cache replaced Overpass on 2026-07-08. */
export const ACTIVE_DUTY_MAPS = ["de_ancient", "de_anubis", "de_cache", "de_dust2", "de_inferno", "de_mirage", "de_nuke"];

/**
 * Convert game-world coordinates to pixel coordinates on the radar image.
 */
export function worldToRadar(
  map: MapConfig,
  gameX: number,
  gameY: number,
  gameZ?: number
): { x: number; y: number } {
  const o = floorOrigin(map, gameZ);
  return {
    x: (gameX - o.posX) / map.scale,
    y: (o.posY - gameY) / map.scale,
  };
}

/**
 * Get map config by name, with fallback.
 */
export function getMapConfig(mapName: string): MapConfig | undefined {
  // Normalize: remove prefixes, handle variations
  const normalized = mapName.toLowerCase().replace(/^(cs_|de_|ar_)/, "de_");
  return MAP_CONFIGS[normalized] ?? MAP_CONFIGS[mapName];
}

/** What a map canvas needs (plain data, safe to pass to client components); null for a map without a radar. */
export function radarConfigFor(mapName: string): RadarConfig | null {
  const c = getMapConfig(mapName);
  if (!c) return null;
  const { posX, posY, scale, width, height, radarImage, content, lower } = c;
  return { posX, posY, scale, width, height, radarImage, content, ...(lower && { lower }) };
}

/**
 * Small WebP radar for map thumbnails (160 px, `npm run maps:webp`), or the
 * full PNG for a map without a config (S28).
 */
export function mapThumbUrl(mapName: string): string {
  const config = getMapConfig(mapName);
  return config ? `/maps/thumbs/${config.name}.webp` : `/maps/${mapName}_radar.png`;
}
