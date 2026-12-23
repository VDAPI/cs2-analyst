"use client";

import { useEffect, useMemo, useState } from "react";
import type { ZoneShapes } from "@/lib/analysis/duel-zones-load";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { ZoneArea } from "@/lib/canvas/zone-balance";
import { makePlane, worldToZoneCanvas, zoneCanvasToWorld, zoneRadar, type FloorMode } from "@/lib/canvas/zone-radar";
import { sameFloor } from "@/lib/team/zones";
import { MAP_CONFIGS } from "@/lib/utils/maps";
import { makeFloors, makeGameLayer, makeScene, ownerAt, type Scene } from "./callout-scene";
import { useRadarImage } from "./use-canvas";

/** Shapes per map, floor and version of the zones: worked out once, every filter only repaints them. */
const cache = new Map<string, Scene>();
const CACHE_LIMIT = 6;

const versionOf = (shapes: ZoneShapes) =>
  `${shapes.cells.length}|${shapes.cells.reduce((n, c) => n + c.count, 0)}|${shapes.places.map((p) => p.short).join()}|${JSON.stringify(shapes.zones.map((z) => [z.name, z.points, z.level]))}`;

export interface MapRadar {
  config: RadarConfig | null;
  image: HTMLImageElement | null;
  /** "switch": two floors that overlap on the radar, shown one at a time. */
  mode: FloorMode;
}

/** A map without a radar: a grid and points, no positions. */
const NO_RADAR = { config: null, mode: "one" as FloorMode };

export function useMapRadar(map: string, level: string): MapRadar {
  const { config, mode } = useMemo(() => (MAP_CONFIGS[map] ? zoneRadar(map, level) : NO_RADAR), [map, level]);
  const image = useRadarImage(config?.radarImage ?? `/maps/${map}_radar.png`);
  return { config, image, mode };
}

/** The positions as shapes on the radar; null until the picture is there and they are worked out. */
export function useZoneScene(map: string, level: string, { config, image, mode }: MapRadar, shapes: ZoneShapes) {
  const key = useMemo(() => `${map}|${mode === "switch" ? level : ""}|${versionOf(shapes)}`, [map, mode, level, shapes]);
  const [ready, setReady] = useState<{ key: string; scene: Scene } | null>(() => (cache.has(key) ? { key, scene: cache.get(key)! } : null));

  useEffect(() => {
    if (!config || !image) return;
    const hit = cache.get(key);
    if (hit) {
      setReady({ key, scene: hit });
      return;
    }
    // After the radar and the numbers are on screen: this is the only slow step.
    const id = setTimeout(() => {
      const shown = mode === "switch" ? level : "";
      const plane = makePlane(worldToZoneCanvas(config), zoneCanvasToWorld(config), mode, shown, config.lower?.below);
      const places = shapes.places.map((p) => ({ raw: p.raw, short: p.short, human: p.raw, ctSpot: "", laneA: "", laneB: "", edited: false }));
      const cells = shown ? shapes.cells.filter((c) => c.level === shown) : shapes.cells;
      const zones = shown ? shapes.zones.filter((z) => sameFloor(z.level, shown)) : shapes.zones;
      const layer = makeGameLayer(cells, places, shapes.cellSize, plane, makeFloors(image, plane));
      const scene = makeScene(layer, places, zones, plane, "CT", null);
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
      cache.set(key, scene);
      setReady({ key, scene });
    }, 0);
    return () => clearTimeout(id);
  }, [key, config, image, mode, level, shapes]);

  const scene = ready?.key === key ? ready.scene : null;
  return useMemo(
    () =>
      scene && {
        areas: scene.names as ZoneArea[],
        /** Name of the position under a canvas point. */
        placeAt: (x: number, y: number): string | null => {
          const owner = ownerAt(scene, [x, y]);
          return owner?.kind === "zone" ? owner.zone.name : owner?.kind === "place" ? owner.place.short : null;
        },
      },
    [scene]
  );
}
