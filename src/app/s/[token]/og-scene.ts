/**
 * The map on a link's picture: radar, players, kills and drawings at one tick
 * of the clip, as one flat JPEG for next/og. Reads nothing outside the clip.
 * Same shapes as the film (`src/lib/canvas/scene-players.ts`), drawn as SVG
 * because there is no canvas on the server.
 */
import { join } from "node:path";
import { prisma } from "@/lib/db/prisma";
import { MOMENT_CLIP } from "@/lib/sharing/share";
import { CANVAS_COLORS as C, sideColor } from "@/lib/canvas/palette";
import { TOOL_CANVAS_SIZE, makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import type { ClipDrawing, ClipShare } from "@/lib/clips/clip";
import { posterOf } from "@/lib/clips/poster";
import { playersAt } from "@/lib/replay/frames";
import type { NoteColor, NoteShape } from "@/lib/replay/notes";
import { decodeRoundTicks } from "@/lib/replay/round-ticks";
import { curveThrough, type Pt } from "@/lib/replay/sketch";
import { TICK_RATE, type PlayerSnapshot, type Side } from "@/lib/replay/types";
import { radarConfigFor } from "@/lib/utils/maps";

export const OG_SIZE = { width: 1200, height: 630 };
/** The map is a square on the right. */
export const MAP_X = OG_SIZE.width - OG_SIZE.height;
const MAP_PX = OG_SIZE.height;
const FADE_PX = 110;

/** Token radius, px of the picture. */
const TOKEN = 15;
const NOSE = 1.7;
/** Room a token takes with its tip and ring. */
const REACH = TOKEN + 9;
const SMOKE_U = 144;
const SMOKE_S = 18;
/** Closest look at a player's clip, and the widest before it is the whole map. */
const ZOOM = { max: 2.3, min: 1.15 };
const LABEL_H = 34;
const LABEL_CHARS = 13;

export interface OgLabel {
  x: number;
  y: number;
  w: number;
  name: string;
  color: string;
}

/** What to show; null `clip`: a moment link. */
export interface OgMoment {
  matchId: string;
  map: string;
  round: number;
  tick: number;
  steamId: string | null;
  clip: ClipShare | null;
}

interface Drawn {
  view: { x: number; y: number; side: number };
  marks: string;
  labels: OgLabel[];
}

const n = (v: number) => v.toFixed(1);

const NOTE_COLOR: Record<NoteColor, string> = { lime: C.accent2, ct: C.ct, t: C.t, red: C.mistake };

function shapeSvg(shape: NoteShape, at: (p: Pt, z?: number) => Pt): string {
  const color = NOTE_COLOR[shape.color];
  if (shape.type === "pin") {
    const [x, y] = at(shape.at, shape.z);
    return `<path d="M${n(x)} ${n(y)}l-14 -24a17 17 0 1 1 28 0z" fill="${color}" stroke="${C.canvas}" stroke-width="5" paint-order="stroke"/><circle cx="${n(x)}" cy="${n(y - 33)}" r="6" fill="${C.canvas}"/>`;
  }
  const pts = shape.points.map((p) => at(p, shape.z));
  const path = `M${pts[0].map(n)}${pts.length === 2 ? `L${pts[1].map(n)}` : curveThrough(pts).map((s) => `C${s.c1.map(n)} ${s.c2.map(n)} ${s.to.map(n)}`).join("")}`;
  const line = (stroke: string, width: number) => `<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
  let head = "";
  if (shape.type === "arrow") {
    const tip = pts[pts.length - 1];
    const back = [...pts].reverse().find((p) => Math.hypot(p[0] - tip[0], p[1] - tip[1]) > 20) ?? pts[0];
    const a = (Math.atan2(tip[1] - back[1], tip[0] - back[0]) * 180) / Math.PI;
    head = `<path transform="translate(${n(tip[0])} ${n(tip[1])}) rotate(${n(a)})" d="M16 0L-18 -16L-18 16Z" fill="${color}"/>`;
  }
  return line(C.canvas, 13) + line(color, 8) + head;
}

function tokenSvg(p: PlayerSnapshot, [x, y]: Pt, hero: boolean): string {
  const drop = (r: number, nose: number) => {
    const b = Math.acos(1 / nose);
    const [dx, dy] = [r * Math.cos(b), r * Math.sin(b)];
    return `M${n(dx)} ${n(dy)}A${r} ${r} 0 1 1 ${n(dx)} ${n(-dy)}L${n(r * nose)} 0Z`;
  };
  // A light from their eyes, like the film's view cone.
  const cone = hero ? `<path d="M0 0L150 -48A158 158 0 0 1 150 48Z" fill="url(#${p.team})"/>` : "";
  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(-p.yaw)})">${cone}${hero ? `<path d="${drop(TOKEN + 9, NOSE * 0.92)}" fill="${C.accent}"/>` : ""}<path d="${drop(TOKEN, NOSE)}" fill="${sideColor(p.team)}" stroke="${C.canvas}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"/></g>`;
}

const bodySvg = ([x, y]: Pt, side: Side | undefined) =>
  `<g transform="translate(${n(x)} ${n(y)})"><circle r="${TOKEN}" fill="${C.mistake}" stroke="${C.canvas}" stroke-width="12"/><circle r="${TOKEN}" fill="${C.mistake}" stroke="${sideColor(side)}" stroke-width="5"/><path d="M-6 -6L6 6M6 -6L-6 6" stroke="${C.canvas}" stroke-width="5" stroke-linecap="round"/></g>`;

/** Names under their players; beside or above when somebody is there, or not at all. */
function placeLabels(wanted: Array<{ at: Pt; name: string; side: Side }>, taken: Pt[]): OgLabel[] {
  const out: OgLabel[] = [];
  const boxes: Array<[number, number, number, number]> = taken.map(([x, y]) => [x - REACH, y - REACH, x + REACH, y + REACH]);
  for (const { at: [px, py], name, side } of wanted) {
    if (!name) continue;
    const text = name.length > LABEL_CHARS ? `${name.slice(0, LABEL_CHARS - 1)}…` : name;
    const w = Math.round(text.length * 12.6 + 20);
    const gap = TOKEN + 12;
    const spots: Pt[] = [[px - w / 2, py + gap], [px - w / 2, py - gap - LABEL_H], [px + gap + 6, py - LABEL_H / 2], [px - gap - 6 - w, py - LABEL_H / 2]];
    const free = spots.find(([x, y]) => {
      const box = [x, y, x + w, y + LABEL_H];
      return x >= MAP_X + 30 && x + w <= OG_SIZE.width - 10 && y >= 10 && y + LABEL_H <= OG_SIZE.height - 10 && boxes.every((b) => box[2] <= b[0] || box[0] >= b[2] || box[3] <= b[1] || box[1] >= b[3]);
    });
    if (!free) continue;
    boxes.push([free[0], free[1], free[0] + w, free[1] + LABEL_H]);
    out.push({ x: Math.round(free[0]), y: Math.round(free[1]), w, name: text, color: sideColor(side) });
  }
  return out;
}

const wholeMap = (config: RadarConfig): Drawn["view"] => {
  const box = config.content ?? { x: 0, y: 0, w: TOOL_CANVAS_SIZE, h: TOOL_CANVAS_SIZE };
  const side = Math.max(box.w, box.h) * 1.04;
  return { x: box.x + box.w / 2 - side / 2, y: box.y + box.h / 2 - side / 2, side };
};

/** Everything in sight of `points`, no closer than the film and never past the edge of the map. */
function viewOf(points: Pt[], config: RadarConfig): Drawn["view"] {
  const whole = wholeMap(config);
  if (points.length === 0) return whole;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const side = Math.min(whole.side, Math.max(TOOL_CANVAS_SIZE / ZOOM.max, Math.min(TOOL_CANVAS_SIZE / ZOOM.min, Math.max(x1 - x0, y1 - y0) / 0.62)));
  const inside = (c: number, from: number) => Math.min(from + whole.side - side, Math.max(from, c - side / 2));
  return { x: inside((x0 + x1) / 2, whole.x), y: inside((y0 + y1) / 2, whole.y), side };
}

async function draw(m: OgMoment, config: RadarConfig, clean: (s: string) => string): Promise<Drawn | null> {
  const around = MOMENT_CLIP.before * TICK_RATE;
  const [from, to] = m.clip ? [m.clip.from, m.clip.to] : [m.tick - around, m.tick + around];
  const round = await prisma.round.findUnique({
    where: { matchId_number: { matchId: m.matchId, number: m.round } },
    select: {
      ticks: true,
      kills: { where: { tick: { gte: from, lte: to } }, orderBy: { tick: "asc" } },
      grenades: { where: { grenadeType: "SMOKE", tick: { lte: to } }, select: { tick: true, duration: true, landPosX: true, landPosY: true, landPosZ: true } },
      bombs: { where: { tick: { lte: to } }, orderBy: { tick: "asc" } },
    },
  });
  if (!round?.ticks) return null;
  const frames = decodeRoundTicks(round.ticks);
  const heroes = m.clip?.players?.length ? m.clip.players : m.steamId ? [m.steamId] : null;
  const poster = m.clip ? posterOf(m.clip, round.kills, heroes) : { tick: m.tick, kills: [] };
  const players = playersAt(frames, poster.tick);
  if (players.length === 0) return null;
  const sideOf = new Map(players.map((p) => [p.steamId, p.team]));
  const kills = round.kills.filter((k) => poster.kills.includes(k.tick) && (!heroes || heroes.includes(k.attackerSteamId)));
  const bodies = new Map(kills.map((k) => [k.victimSteamId, k]));
  const alive = players.filter((p) => p.isAlive && !bodies.has(p.steamId));
  const drawings: ClipDrawing[] = (m.clip?.drawings ?? []).slice(0, 1);

  const stage = makeWorldToCanvas(config);
  const on = (x: number, y: number, z?: number | null): Pt => {
    const c = stage(x, y, z);
    return [c.x, c.y];
  };
  const about = alive.filter((p) => heroes?.includes(p.steamId) || p.steamId === m.clip?.target).map((p) => on(p.x, p.y, p.z));
  for (const k of heroes ? kills : []) about.push(on(k.victimPosX, k.victimPosY, k.victimPosZ));
  for (const s of heroes ? drawings.flatMap((d) => d.shapes) : []) about.push(...(s.type === "pin" ? [s.at] : s.points).map((p) => on(p[0], p[1], s.z)));
  const view = viewOf(about, config);

  const k = MAP_PX / view.side;
  const px = ([x, y]: Pt): Pt => [MAP_X + (x - view.x) * k, (y - view.y) * k];
  const at = (x: number, y: number, z?: number | null) => px(on(x, y, z));
  const unitPx = (TOOL_CANVAS_SIZE / config.width / config.scale) * k;
  const plant = round.bombs.find((b) => b.type === "PLANTED" && b.tick <= poster.tick);

  const marks = [
    ...round.grenades
      .filter((g) => g.tick <= poster.tick && poster.tick - g.tick < (g.duration ? g.duration / 1000 : SMOKE_S) * TICK_RATE)
      .map((g) => {
        const [x, y] = at(g.landPosX, g.landPosY, g.landPosZ);
        return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(SMOKE_U * unitPx)}" fill="${C.textSecondary}" fill-opacity="0.5" stroke="${C.textSecondary}" stroke-opacity="0.8" stroke-width="2"/>`;
      }),
    ...drawings.flatMap((d) => d.shapes.map((s) => shapeSvg(s, ([x, y], z) => at(x, y, z)))),
    ...(plant ? [at(plant.posX, plant.posY, plant.posZ)].map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="20" fill="none" stroke="${C.t}" stroke-width="4"/><rect x="${n(x - 10)}" y="${n(y - 7)}" width="20" height="14" rx="3" fill="${C.t}"/>`) : []),
    ...kills.map((e) => {
      const a = at(e.attackerPosX, e.attackerPosY, e.attackerPosZ);
      const b = at(e.victimPosX, e.victimPosY, e.victimPosZ);
      return `<path d="M${a.map(n)}L${b.map(n)}" stroke="${sideColor(sideOf.get(e.attackerSteamId))}" stroke-width="4" stroke-opacity="0.85"/>`;
    }),
    ...[...bodies.values()].map((e) => bodySvg(at(e.victimPosX, e.victimPosY, e.victimPosZ), sideOf.get(e.victimSteamId))),
    ...[...alive].sort((a, b) => Number(!!heroes?.includes(a.steamId)) - Number(!!heroes?.includes(b.steamId))).map((p) => tokenSvg(p, at(p.x, p.y, p.z), !!heroes?.includes(p.steamId))),
  ].join("");

  const spot = new Map<string, Pt>(alive.map((p) => [p.steamId, at(p.x, p.y, p.z)]));
  for (const e of bodies.values()) spot.set(e.victimSteamId, at(e.victimPosX, e.victimPosY, e.victimPosZ));
  const rank = (p: PlayerSnapshot) => (heroes?.includes(p.steamId) ? 0 : bodies.has(p.steamId) ? 1 : 2);
  const named = players.filter((p) => spot.has(p.steamId)).sort((a, b) => rank(a) - rank(b));
  return {
    view,
    marks,
    labels: placeLabels(named.map((p) => ({ at: spot.get(p.steamId)!, name: clean(p.name), side: p.team })), [...spot.values()]),
  };
}

/** The whole background with the map on the right, and the names to write over it. Without a picture (no sharp, unknown map) null. */
export async function ogScene(m: OgMoment | { map: string }, clean: (s: string) => string): Promise<{ image: string; labels: OgLabel[] } | null> {
  const config = radarConfigFor(m.map);
  if (!config?.radarImage) return null;
  const drawn = "matchId" in m ? await draw(m, config, clean) : null;
  const { x, y, side } = drawn?.view ?? wholeMap(config);
  try {
    const { default: sharp } = await import("sharp");
    const file = join(process.cwd(), "public", config.radarImage);
    const px = ((await sharp(file).metadata()).width ?? TOOL_CANVAS_SIZE) / TOOL_CANVAS_SIZE;
    const [left, top] = [Math.max(0, x), Math.max(0, y)];
    const [w, h] = [Math.min(TOOL_CANVAS_SIZE, x + side) - left, Math.min(TOOL_CANVAS_SIZE, y + side) - top];
    const k = MAP_PX / side;
    const radar = await sharp(file)
      .extract({ left: Math.floor(left * px), top: Math.floor(top * px), width: Math.floor(w * px), height: Math.floor(h * px) })
      .resize(Math.floor(w * k), Math.floor(h * k), { fit: "fill" })
      // Links are seen small, often on a phone.
      .modulate({ brightness: 1.35 })
      .png()
      .toBuffer();
    const cone = (id: Side) => `<linearGradient id="${id}"><stop stop-color="${sideColor(id)}" stop-opacity="0.55"/><stop offset="1" stop-color="${sideColor(id)}" stop-opacity="0.05"/></linearGradient>`;
    const over = `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_SIZE.width}" height="${OG_SIZE.height}"><defs>${cone("CT")}${cone("T")}<linearGradient id="fade"><stop stop-color="${C.surface1}"/><stop offset="1" stop-color="${C.surface1}" stop-opacity="0"/></linearGradient><clipPath id="map"><rect x="${MAP_X}" width="${MAP_PX}" height="${MAP_PX}"/></clipPath></defs><g clip-path="url(#map)">${drawn?.marks ?? ""}</g><rect x="${MAP_X}" width="${FADE_PX}" height="${MAP_PX}" fill="url(#fade)"/></svg>`;
    const jpeg = await sharp({ create: { ...OG_SIZE, channels: 3, background: C.surface1 } })
      .composite([
        { input: { create: { width: MAP_PX, height: MAP_PX, channels: 3, background: C.canvas } }, left: MAP_X, top: 0 },
        { input: radar, left: MAP_X + Math.round((left - x) * k), top: Math.round((top - y) * k) },
        { input: Buffer.from(over), left: 0, top: 0 },
      ])
      .jpeg({ quality: 92, chromaSubsampling: "4:4:4" })
      .toBuffer();
    return { image: `data:image/jpeg;base64,${jpeg.toString("base64")}`, labels: drawn?.labels ?? [] };
  } catch (err) {
    console.warn("[share image]", err);
    return null;
  }
}
