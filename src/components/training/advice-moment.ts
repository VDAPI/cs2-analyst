/**
 * The still picture of one finding for the week's advice: who stood where at
 * that tick, straight from the stored replay frames. Only the player, the enemy
 * the finding is about and their own team are drawn, never the enemies the
 * team knew nothing about. Pure; the rows come from advice-tab.tsx.
 */
import type { MomentMark, MomentPlayer } from "@/components/studio";
import { floorOf, makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import type { FindingValue } from "@/lib/findings/detect";
import { METERS_PER_UNIT } from "@/lib/roles/view";
import type { ReplayFrame, ReplaySample } from "@/lib/replay/round-ticks";
import type { RadarCrop } from "@/lib/studio/radar-crop";

export interface MomentPicture {
  radarImage: string;
  crop: RadarCrop;
  players: MomentPlayer[];
  /** Lines only; every text is a tag, so small previews can leave them out. */
  marks: MomentMark[];
  /** Where the player looked, and the angle between that and the enemy. */
  look: { from: Point; to: Point; wedge: string | null } | null;
  tags: MomentTag[];
  /** Metres between the player and the enemy, height included. */
  foeMeters: number | null;
}

export interface MomentTag {
  kind: "value" | "name";
  /** Middle of the text. */
  at: Point;
  text: string;
}

export interface PictureInput {
  type: string;
  steamId: string;
  targetSteamId: string | null;
  tick: number;
  values: FindingValue[];
  /** Frames of the round, oldest first. */
  frames: ReplayFrame[];
  kills: Array<{ tick: number; attackerSteamId: string; victimSteamId: string }>;
  grenades: Array<{ tick: number; throwerSteamId: string; grenadeType: string; throwPosX: number; throwPosY: number; throwPosZ: number; landPosX: number; landPosY: number; landPosZ: number }>;
  config: RadarConfig;
  /** Name under the player's own dot. */
  you: string;
}

type Point = [number, number];

const TICK_RATE = 64;
/** The picture is 16:9; at least this wide on the 1024 px radar, so close fights aren't blown up. */
const MIN_WIDTH = 208;
const ASPECT = 16 / 9;
/** Width in CSS px of a preview in one of three columns: sizes of dots and texts below are for it. */
const SHOWN_WIDTH = 340;
/** Dots the advice is about must be this far apart (CSS px); closer, there is nothing to see. */
const MIN_APART = 20;

/** The grenade a utility finding is about. */
const GRENADE_OF: Record<string, readonly string[]> = {
  smoke_early: ["SMOKE"],
  smoke_void: ["SMOKE"],
  flash_blind: ["FLASH"],
  team_flash: ["FLASH"],
  flash_no_peek: ["FLASH"],
  he_no_effect: ["HE"],
  molotov_no_effect: ["MOLOTOV", "INCENDIARY"],
  nade_team_damage: ["HE", "MOLOTOV", "INCENDIARY"],
  lineup_miss: ["SMOKE", "MOLOTOV", "INCENDIARY"],
};
const GRENADE_LABEL: Record<string, string> = { SMOKE: "smoke", FLASH: "flash", HE: "HE", MOLOTOV: "molotov", INCENDIARY: "molotov" };
/** Where the crosshair pointed is the point of these. */
const LOOK_TYPES = new Set(["crosshair", "reaction", "overflick"]);
/** Heard, not seen: the nearer the enemy, the clearer the example. */
const NEAR_TYPES = new Set(["noise", "jump"]);
/** The finding's own number says more than the distance. */
const VALUE_TYPES = new Set(["crosshair", "reaction", "overflick", "moving_shot", "late_strafe"]);
/** A death or a missed trade: the distance that matters is to the teammate. */
const MATE_TYPES = new Set(["untraded_death", "entry_death", "lurk_death", "retake_solo", "isolated_aggression"]);

type Spot = { x: number; y: number; z: number };

/** In 3D: on Nuke or Vertigo the enemy may be right above. */
const metersBetween = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * METERS_PER_UNIT;
const meters = (a: Spot, b: Spot) => `${Math.round(metersBetween(a, b))} m`;
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Last frame at or before the tick, so a player who dies on it still stands. */
export function frameAt(frames: ReplayFrame[], tick: number): ReplayFrame | null {
  let found: ReplayFrame | null = frames[0] ?? null;
  for (const f of frames) {
    if (f.tick > tick) break;
    found = f;
  }
  return found;
}

/** 16:9 window around the points, inside the radar when it fits. */
export function pictureCrop(points: Point[]): RadarCrop {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.ceil(Math.max(MIN_WIDTH, (x1 - x0) * 1.55, (y1 - y0) * 1.7 * ASPECT) / 16) * 16;
  const h = w / ASPECT;
  const place = (mid: number, size: number) => (size >= 1024 ? 512 - size / 2 : Math.min(1024 - size, Math.max(0, mid - size / 2)));
  return { x: Math.round(place((x0 + x1) / 2, w)), y: Math.round(place((y0 + y1) / 2, h)), w, h };
}

/** Which moment is shown depends on what the pictures hold, so all of them are needed at once. */
export const comparesPictures = (type: string): boolean => NEAR_TYPES.has(type);

/** Advice shows its first moment: one with a picture, and for noise the one with the enemy nearest. */
export function orderMoments<M extends { picture: MomentPicture | null }>(type: string, moments: M[]): M[] {
  const rank = (m: M) => (!m.picture ? Infinity : NEAR_TYPES.has(type) ? m.picture.foeMeters ?? 1e6 : 0);
  return [...moments].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)));
}

/** Null when the round has no frame of the player, or the dots would sit on one another. */
export function momentPicture(o: PictureInput): MomentPicture | null {
  const frame = frameAt(o.frames, o.tick);
  const me = frame?.players.find((p) => p.steamId === o.steamId);
  if (!frame || !me) return null;
  const toRadar = makeWorldToCanvas(o.config, 1024);
  // The height decides the floor: on Nuke and Vertigo both are drawn, next to each other.
  const at = (p: Spot): Point => {
    const c = toRadar(p.x, p.y, p.z);
    return [round1(c.x), round1(c.y)];
  };

  const near = (tick: number, seconds: number) => Math.abs(tick - o.tick) <= seconds * TICK_RATE;
  const byDistance = (a: { tick: number }, b: { tick: number }) => Math.abs(a.tick - o.tick) - Math.abs(b.tick - o.tick);
  const kinds = GRENADE_OF[o.type];
  const grenade = kinds
    ? o.grenades.filter((g) => g.throwerSteamId === o.steamId && kinds.includes(g.grenadeType) && near(g.tick, 8)).sort(byDistance)[0]
    : undefined;

  const mine = at(grenade ? { x: grenade.throwPosX, y: grenade.throwPosY, z: grenade.throwPosZ } : me);
  const myDeath = o.kills.find((k) => k.victimSteamId === o.steamId && near(k.tick, 0.25));
  const foe = o.targetSteamId ? frame.players.find((p) => p.steamId === o.targetSteamId && p.team !== me.team) : undefined;
  const team = frame.players.filter((p) => p.team === me.team && p.steamId !== o.steamId);
  const fallenKill =
    o.type === "missed_trade" && foe
      ? o.kills
          .filter((k) => k.attackerSteamId === foe.steamId && near(k.tick, 5) && team.some((p) => p.steamId === k.victimSteamId))
          .sort(byDistance)[0]
      : undefined;
  // Where he fell: on later frames a dead player may no longer have a place.
  const fallen = fallenKill && frameAt(o.frames, fallenKill.tick - 1)?.players.find((p) => p.steamId === fallenKill.victimSteamId);

  const marks: MomentMark[] = [];
  const points: Point[] = [mine];
  /** The dots the advice is about; each needs its own place. */
  const subjects: Point[] = [mine];
  const players: MomentPlayer[] = [];
  const dot = (p: ReplaySample, extra: Partial<MomentPlayer> = {}): MomentPlayer => {
    const [x, y] = at(p);
    return { x, y, side: p.team, ...extra };
  };
  /** The one number of the picture, on the line or in the wedge it belongs to. */
  let value: { text: string; at: Point; beside: Point } | null = null;
  const onLine = (a: Point, b: Point, text: string) => {
    const len = gap(a, b) || 1;
    const mid: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const beside: Point = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    return { text, at: mid, beside };
  };
  let look: MomentPicture["look"] = null;

  if (foe) {
    points.push(at(foe));
    if (!grenade) subjects.push(at(foe));
    const known = !foe.spottedBy || foe.spottedBy.some((id) => id === o.steamId || team.some((p) => p.steamId === id));
    const killer = myDeath?.attackerSteamId === foe.steamId || fallen;
    players.push(dot(foe, { state: killer ? "killer" : known ? "alive" : "unseen" }));
  }

  if (grenade) {
    const land = at({ x: grenade.landPosX, y: grenade.landPosY, z: grenade.landPosZ });
    points.push(land);
    subjects.push(land);
    marks.push({ kind: "route", points: [mine, land], tone: "warning" });
    value = { text: GRENADE_LABEL[grenade.grenadeType] ?? "", at: land, beside: [0, 1] };
  } else if (fallen && foe) {
    const spot = at(fallen);
    points.push(spot);
    subjects.push(spot);
    marks.push({ kind: "shot", from: at(foe), to: spot }, { kind: "distance", from: mine, to: spot, label: "" });
    value = onLine(mine, spot, meters(me, fallen));
    players.push(dot(fallen, { state: "dead" }));
  } else if (foe && myDeath) {
    marks.push({ kind: "shot", from: at(foe), to: mine });
    const mate = MATE_TYPES.has(o.type)
      ? team.filter((p) => p.isAlive).sort((a, b) => metersBetween(a, me) - metersBetween(b, me))[0]
      : undefined;
    if (mate) {
      points.push(at(mate));
      marks.push({ kind: "distance", from: mine, to: at(mate), label: "" });
      value = onLine(mine, at(mate), meters(me, mate));
    }
  } else if (foe) {
    const spot = at(foe);
    marks.push({ kind: "distance", from: mine, to: spot, label: "" });
    const v = VALUE_TYPES.has(o.type) ? o.values[0] : undefined;
    value = onLine(mine, spot, v ? `${Math.round(v.value)}${v.unit === "°" ? "°" : ` ${v.unit}`}` : meters(me, foe));
    if (LOOK_TYPES.has(o.type)) {
      const reach = Math.min(160, Math.max(48, gap(mine, spot)));
      // Radar y grows down.
      const yaw = (-me.yaw * Math.PI) / 180;
      const to = polar(mine, yaw, reach);
      points.push(to);
      // From the world, not the picture: another floor is drawn somewhere else.
      const foeYaw = Math.atan2(me.y - foe.y, foe.x - me.x);
      const turn = Math.atan2(Math.sin(foeYaw - yaw), Math.cos(foeYaw - yaw));
      const wedge = v?.unit === "°" ? sector(mine, yaw, turn, reach * 0.6) : null;
      look = { from: mine, to, wedge };
      if (wedge) {
        const mid = yaw + turn / 2;
        value = { text: value.text, at: polar(mine, mid, reach * 0.45), beside: [Math.cos(mid), Math.sin(mid)] };
      }
    }
  }

  const crop = pictureCrop(points);
  const px = crop.w / SHOWN_WIDTH;
  // The line starts at the edge of our dot, not over it.
  if (look) look.from = toward(look.from, look.to, 8 * px);
  if (subjects.some((a, i) => subjects.some((b, j) => j > i && gap(a, b) < MIN_APART * px))) return null;

  // The rest of the team, where the window shows them.
  for (const mate of team) {
    if (!mate.isAlive || mate.steamId === fallen?.steamId) continue;
    const p = dot(mate);
    if (p.x > crop.x + 6 && p.x < crop.x + crop.w - 6 && p.y > crop.y + 6 && p.y < crop.y + crop.h - 6) players.push(p);
  }
  players.push({ x: mine[0], y: mine[1], side: me.team, state: myDeath ? "dead" : "alive" });

  // Texts keep off the dots, the lines and one another; sizes in CSS px turned into radar px.
  const taken: Box[] = players.map((p) => box([p.x, p.y], 16 * px, 16 * px));
  const lines = [...marks.flatMap(segments), ...(look ? [[look.from, look.to] as const] : [])];
  const inPicture = ([x, y]: Point, w: number, h: number): Point => [
    Math.min(crop.x + crop.w - w / 2 - 4 * px, Math.max(crop.x + w / 2 + 4 * px, x)),
    Math.min(crop.y + crop.h - h / 2 - 4 * px, Math.max(crop.y + h / 2 + 4 * px, y)),
  ];
  const place = (options: Point[], w: number, h: number, crossed: (b: Box) => number): Point => {
    const scored = options.map((p) => inPicture(p, w, h)).map((p) => {
      const b = box(p, w, h);
      return { p, b, cost: taken.filter((t) => overlap(t, b)).length * 3 + crossed(b) };
    });
    const best = scored.reduce((a, c) => (c.cost < a.cost ? c : a));
    taken.push(best.b);
    return [round1(best.p[0]), round1(best.p[1])];
  };
  const tags: MomentTag[] = [];
  const name = place(
    [18, -18].map((dy): Point => [mine[0], mine[1] + dy * px]),
    (o.you.length * 8 + 4) * px,
    14 * px,
    (b) => lines.filter(([p, q]) => crosses(b, p, q)).length
  );
  tags.push({ kind: "name", at: name, text: o.you });
  if (value?.text) {
    const num = value;
    const offsets = grenade ? [24, -24] : [0, 26, -26, 44, -44];
    const spot = place(
      offsets.map((d): Point => [num.at[0] + num.beside[0] * d * px, num.at[1] + num.beside[1] * d * px]),
      (num.text.length * 8.5 + 14) * px,
      24 * px,
      () => 0
    );
    tags.push({ kind: "value", at: spot, text: num.text });
  }
  return {
    // Train draws both floors in one place, each on its own picture.
    radarImage: (floorOf(o.config, me.z) === "lower" && o.config.lower?.radarImage) || o.config.radarImage,
    crop,
    players,
    marks,
    look,
    tags,
    foeMeters: foe ? metersBetween(me, foe) : null,
  };
}

const round1 = (v: number) => Math.round(v * 10) / 10;
const polar = (c: Point, angle: number, r: number): Point => [round1(c[0] + Math.cos(angle) * r), round1(c[1] + Math.sin(angle) * r)];

function toward(a: Point, b: Point, by: number): Point {
  const share = by / (gap(a, b) || 1);
  return [round1(a[0] + (b[0] - a[0]) * share), round1(a[1] + (b[1] - a[1]) * share)];
}

/** SVG path of the slice between two directions. */
function sector(c: Point, from: number, turn: number, r: number): string {
  return `M${c}L${polar(c, from, r)}A${round1(r)} ${round1(r)} 0 0 ${turn > 0 ? 1 : 0} ${polar(c, from + turn, r)}Z`;
}

type Box = { x0: number; x1: number; y0: number; y1: number };
const box = ([x, y]: Point, w: number, h: number): Box => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });
const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

function segments(m: MomentMark): Array<readonly [Point, Point]> {
  if (m.kind === "distance" || m.kind === "shot") return [[m.from, m.to]];
  return m.kind === "route" ? m.points.slice(1).map((p, i) => [m.points[i], p] as const) : [];
}

/** Whether the line runs through the box. */
function crosses(b: Box, [x0, y0]: Point, [x1, y1]: Point): boolean {
  let [from, to] = [0, 1];
  for (const [d, lo, hi] of [[x1 - x0, b.x0 - x0, b.x1 - x0], [y1 - y0, b.y0 - y0, b.y1 - y0]]) {
    if (d === 0) {
      if (lo > 0 || hi < 0) return false;
      continue;
    }
    from = Math.max(from, Math.min(lo / d, hi / d));
    to = Math.min(to, Math.max(lo / d, hi / d));
  }
  return from <= to;
}
