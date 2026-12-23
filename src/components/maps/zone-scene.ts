"use client";

import { useEffect, useMemo, useState } from "react";
import type { ZoneShapes } from "@/lib/analysis/duel-zones-load";
import type { Region } from "@/lib/analysis/duel-zones";
import { floorOf, makeWorldToCanvas, TOOL_CANVAS_SIZE, type RadarConfig } from "@/lib/canvas/radar";
import type { RegionArea, ZoneArea } from "@/lib/canvas/zone-balance";
import { groupLoops } from "@/lib/canvas/zone-regions";
import { makePlane, worldToZoneCanvas, zoneCanvasToWorld, zoneRadar, type FloorMode } from "@/lib/canvas/zone-radar";
import { sameFloor, zoneArea } from "@/lib/team/zones";
import { MAP_CONFIGS } from "@/lib/utils/maps";
import { makeFloors, makeGameLayer, makeScene, ownerAt, type GameLayer, type Scene } from "./callout-scene";
import { useRadarImage } from "./use-canvas";

/** Shapes per map, floor and version of the zones: worked out once, every filter only repaints them. */
interface Shapes {
  scene: Scene;
  regions: RegionArea[];
}
const cache = new Map<string, Shapes>();
const CACHE_LIMIT = 6;

const versionOf = (shapes: ZoneShapes) =>
  `${shapes.cells.length}|${shapes.cells.reduce((n, c) => n + c.count, 0)}|${shapes.places.map((p) => p.short).join()}|${JSON.stringify([shapes.zones.map((z) => [z.name, z.points, z.level]), shapes.regions])}`;

const nameOf = (owner: Scene["owners"][number] | null): string | null =>
  owner?.kind === "zone" ? owner.zone.name : owner?.kind === "place" ? owner.place.short : null;

/** One outline around all positions of each region. */
function regionAreas(scene: Scene, floor: GameLayer["floor"], regions: ZoneShapes["regions"]): RegionArea[] {
  const owners = new Map<Region, Set<number>>();
  scene.owners.forEach((o, id) => {
    const region = regions?.[nameOf(o) ?? ""];
    if (region && region !== "rest") owners.set(region, (owners.get(region) ?? new Set()).add(id));
  });
  const k = TOOL_CANVAS_SIZE / scene.regions.n;
  return [...owners].flatMap(([region, ids]): RegionArea[] => {
    const all = groupLoops(scene.regions, ids, floor).map((l) => ({ line: l.map(([x, y]) => ({ x: x * k, y: y * k })), area: zoneArea(l) }));
    if (all.length === 0) return [];
    // A stray corner on the other floor (Nuke's Secret) would read as a region of its own.
    const biggest = all.reduce((a, b) => (b.area > a.area ? b : a));
    const loops = all.filter((l) => l.area > biggest.area * 0.1).map((l) => l.line);
    const path = new Path2D();
    for (const l of loops) {
      l.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)));
      path.closePath();
    }
    const end = (of: (p: { x: number; y: number }) => number) => biggest.line.reduce((best, p) => (of(p) > of(best) ? p : best));
    return [{ region, path, ends: [end((p) => -p.y), end((p) => p.y), end((p) => -p.x), end((p) => p.x)] }];
  });
}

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
  const [ready, setReady] = useState<{ key: string; made: Shapes } | null>(() => (cache.has(key) ? { key, made: cache.get(key)! } : null));

  useEffect(() => {
    if (!config || !image) return;
    const hit = cache.get(key);
    if (hit) {
      setReady({ key, made: hit });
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
      const made = { scene, regions: regionAreas(scene, layer.floor, shapes.regions) };
      if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
      cache.set(key, made);
      setReady({ key, made });
    }, 0);
    return () => clearTimeout(id);
  }, [key, config, image, mode, level, shapes]);

  const made = ready?.key === key ? ready.made : null;
  return useMemo(() => {
    if (!made || !config) return null;
    const areas: ZoneArea[] = made.scene.names;
    // A position another one covers (Hut under its roof) keeps its number in its middle.
    const toCanvas = makeWorldToCanvas(config);
    /** Name of the position under a canvas point. */
    const placeAt = (x: number, y: number): string | null => nameOf(ownerAt(made.scene, [x, y]));
    const spots = new Map<string, { x: number; y: number }>();
    for (const [name, p] of Object.entries(shapes.spots)) if (mode !== "switch" || floorOf(config, p.z) === level) spots.set(name, toCanvas(p.x, p.y, p.z));
    for (const a of areas) if (a.anchors[0]) spots.set(a.key, a.anchors[0]);
    return {
      areas,
      regions: made.regions,
      spots,
      placeAt,
      /** Region of the position under a canvas point, null off every position. */
      regionAt: (x: number, y: number): Region | null => shapes.regions?.[placeAt(x, y) ?? ""] ?? null,
      /** Positions with no area of their own whose place on the map is this one's. */
      under: (place: string) => [...spots].flatMap(([name, p]) => (name !== place && placeAt(p.x, p.y) === place ? [name] : [])),
    };
  }, [made, config, mode, level, shapes.spots, shapes.regions]);
}

export type ZoneScene = NonNullable<ReturnType<typeof useZoneScene>>;
