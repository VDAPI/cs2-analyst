/**
 * Where the kills of a round happened, ready to draw: pixels of the 1024 px
 * radar, the part of the map worth showing, numbers that don't cover each
 * other. Pure, covered by `npm run test:findings`.
 */
import { makeWorldToCanvas } from "@/lib/canvas/radar";
import { spreadMarks } from "@/lib/findings/deaths";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import { focusCrop, type XY } from "@/lib/team/play-map";
import { radarConfigFor } from "@/lib/utils/maps";

export interface RoundMapInput {
  kills: {
    tick: number;
    attackerSteamId: string;
    victimSteamId: string;
    attackerPosX: number;
    attackerPosY: number;
    attackerPosZ: number;
    victimPosX: number;
    victimPosY: number;
    victimPosZ: number;
  }[];
  bombs: { type: string; tick: number; posX: number; posY: number; posZ: number }[];
  endTick: number;
}

export interface KillSpot {
  /** Same number in the list and on the map, from 1. */
  nr: number;
  victimSteamId: string;
  /** Killer; null for a suicide or a death to the world. */
  from: XY | null;
  to: XY;
  /** Where the number sits: at the death, or right next to it when another one is there. */
  mark: XY;
}

export interface RoundMapView {
  crop: RadarCrop;
  kills: KillSpot[];
  plant: XY | null;
}

/** Width / height of the picture. */
export const MAP_ASPECT = 1.45;
/** Room of one mark as a share of the picture's width: 22 px and its 2 px ring, on a phone's 360 px. */
const MARK_SHARE = 0.074;

/** Null when the map has no radar or the round has nothing to show on it. */
export function roundMap(map: string, round: RoundMapInput, roster: ReadonlySet<string>): RoundMapView | null {
  const config = radarConfigFor(map);
  if (!config || round.kills.length === 0) return null;
  const at = makeWorldToCanvas(config, 1024);
  const px = (x: number, y: number, z: number): XY => {
    const p = at(x, y, z);
    return [Math.round(p.x), Math.round(p.y)];
  };
  const kills = [...round.kills]
    .sort((a, b) => a.tick - b.tick)
    .map((k) => ({
      victimSteamId: k.victimSteamId,
      from: roster.has(k.attackerSteamId) && k.attackerSteamId !== k.victimSteamId ? px(k.attackerPosX, k.attackerPosY, k.attackerPosZ) : null,
      to: px(k.victimPosX, k.victimPosY, k.victimPosZ),
    }));
  // A plant after the round was decided is not part of it.
  const bomb = round.bombs.find((b) => b.type === "PLANTED" && b.tick <= round.endTick);
  const plant = bomb ? px(bomb.posX, bomb.posY, bomb.posZ) : null;

  const crop = focusCrop(map, [...kills.flatMap((k) => (k.from ? [k.from, k.to] : [k.to])), ...(plant ? [plant] : [])], MAP_ASPECT);
  const gap = crop.w * MARK_SHARE;
  const within = (v: number, from: number, size: number) => Math.round(Math.min(Math.max(v, from + gap / 2), from + size - gap / 2));
  // The bomb takes a place of its own, so no number ends up on it.
  let marks = [...kills.map((k) => k.to), ...(plant ? [plant] : [])].map(([x, y]) => ({ x, y }));
  // Pushed off the picture and back in, two numbers may meet again: a few rounds settle it.
  for (let i = 0; i < 4; i++)
    marks = spreadMarks(marks, gap).map((m) => ({ x: within(m.x, crop.x, crop.w), y: within(m.y, crop.y, crop.h) }));
  return {
    crop,
    kills: kills.map((k, i) => ({ nr: i + 1, ...k, mark: [marks[i].x, marks[i].y] })),
    plant: plant && [marks[kills.length].x, marks[kills.length].y],
  };
}

/** The corner of the picture a small caption covers least there; `size` is its share of the width and height. */
export function freeCorner(crop: RadarCrop, points: readonly (readonly [number, number])[], size: readonly [number, number]): { bottom: boolean; right: boolean } {
  const corners = [
    { bottom: true, right: false },
    { bottom: true, right: true },
    { bottom: false, right: false },
    { bottom: false, right: true },
  ];
  const covered = corners.map(({ bottom, right }) =>
    points.filter(([x, y]) => {
      const [u, v] = [(x - crop.x) / crop.w, (y - crop.y) / crop.h];
      return (right ? 1 - u : u) < size[0] && (bottom ? 1 - v : v) < size[1];
    }).length
  );
  return corners[covered.indexOf(Math.min(...covered))];
}
