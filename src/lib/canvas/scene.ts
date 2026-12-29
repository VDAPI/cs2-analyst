/**
 * One round drawn at one moment: radar, utility, deaths, players, labels.
 * The replay, finding clips, highlights and exported files all draw through
 * this, so they look the same. Browser-only (Canvas 2D), no React.
 */
import { pageFont } from "./page-font";
import type { FindingSeverity } from "@/lib/findings/catalog";
import { TICK_RATE, type PlayerSnapshot, type RoundData } from "@/lib/replay/types";
import { playersAt } from "@/lib/replay/frames";
import { roundPlayers } from "@/lib/replay/round-state";
import { drawFloorLabel, makeWorldToCanvas, type RadarConfig } from "./radar";
import { CANVAS_COLORS as C, alpha, sideColor } from "./palette";
import { LabelLayout, crowded, type LabelItem } from "./labels";
import { prepareRadar, type PreparedRadar } from "./radar-image";
import { BombClock, drawBomb, drawDeaths, drawMistakeBadge, drawMistakeLine, drawMistakeRing, drawShotOrigins, killLines, mistakeStrength, type Body } from "./scene-events";
import { LabelType, drawLabel, drawLeader, drawSlot, drawToken, nickLimit, tokenRadius, type LabelLook, type LabelText, type Token } from "./scene-players";
import { blindLeft, bombAt, roundFacts, shortWeapon, type RoundFacts } from "./scene-round";
import type { Paint } from "./scene-shapes";
import { cloudsAt, drawBlasts, drawClouds, drawCone, drawFlights, drawTimers } from "./scene-utility";
import { Springs, TimerLayout, spreadTokens, type Circle, type Point } from "./spread";

/** Side of the stage in its own units: the radar image spans 0…STAGE_SIZE. */
export const STAGE_SIZE = 1024;

export interface SceneFrame {
  data: RoundData;
  /** Fractional while playing. */
  tick: number;
  /** Stage units per CSS pixel (output pixel in exported files). */
  ui: number;
  /** Visible rectangle in stage units: labels stay inside it. */
  view: { x: number; y: number; w: number; h: number };
  /** Nick and an HP bar, the number once the player is hurt. "full": the selected player gets weapon and HP. "small" (phones, small clips): shorter nicks. */
  labels: "full" | "small" | "off";
  /** With "small": the selected player still gets weapon and HP (clips have no player list beside them). */
  selectedInFull?: boolean;
  layers: { grenades: boolean; sight: boolean };
  selected: string | null;
  /** The mistake being shown: marks the player and the line to the enemy. */
  mistake?: { steamId: string; targetSteamId: string | null; severity: FindingSeverity; tick: number } | null;
  /** Off for prefers-reduced-motion. */
  pulse?: boolean;
  /** Buttons lying over the map: labels keep off them. CSS pixels from the view's corner. */
  covers?: Circle[];
  /** Drawings on the map, in stage units: over the floor, under players and labels. */
  under?: (ctx: CanvasRenderingContext2D) => void;
}

export interface Scene {
  /** `ctx` is already transformed to stage units. Paints the background too. */
  draw: (ctx: CanvasRenderingContext2D, frame: SceneFrame) => void;
  /** Player under a point (stage units) in the last drawn frame. */
  hit: (x: number, y: number) => string | null;
}

export interface SceneOptions {
  map: RadarConfig | null;
  /** Null until loaded: draws a grid and the map's name. */
  radar: HTMLImageElement | null;
  mapName: string;
}

/** A longer step than this (or any step back) is a jump: labels are laid out afresh. */
const JUMP_TICKS = TICK_RATE;
/** Moments a label's spot should stay free for, in seconds. */
const LOOK_AHEAD_S = [0.25, 0.5, 0.75, 1, 1.5, 2];
/** Finger-sized reach around a token, in CSS pixels. */
const HIT_PX = 22;
/** While more of a flash than this is left, the player sees nothing worth drawing. */
const BLIND_CONE = 0.4;
/** Tokens this far outside the view still count (their edge shows). */
const VIEW_MARGIN_PX = 9;

/** Keeps label positions between frames, so make one per canvas. */
export function createScene(options: SceneOptions): Scene {
  // `z` is ignored by one-level maps.
  const project: (x: number, y: number, z?: number) => Point = makeWorldToCanvas(options.map, STAGE_SIZE);
  const origin = project(0, 0);
  const far = project(1000, 0);
  const stagePerUnit = Math.hypot(far.x - origin.x, far.y - origin.y) / 1000;

  /** The drawn part of the radar, in stage units. */
  const mapWidth = options.map?.content ? (options.map.content.w / options.map.width) * STAGE_SIZE : STAGE_SIZE;

  const labels = new LabelLayout();
  const timers = new TimerLayout();
  const nudges = new Springs();
  const bombClock = new BombClock();
  const background = createBackground(options);
  let text: LabelType | null = null;
  let fonts: Paint["fonts"] | null = null;
  /** The scene has no translations: its only word that isn't a name. */
  let lower = "";
  let display = "";

  let data: RoundData | null = null;
  /** Numbers of the players, as on the rosters and the timeline. */
  let slots = new Map<string, string>();
  let facts: RoundFacts | null = null;
  let lastTick = 0;
  /** Canvas size in CSS pixels, `w×h`. */
  let lastSize = "";
  let shown: { tokens: Token[]; labels: Array<{ id: string; x: number; y: number; w: number; h: number }>; ui: number } | null = null;

  /** Seconds since the last frame, 0 after a jump; forgets the layout then. */
  function step(frame: SceneFrame): number {
    const moved = frame.tick - lastTick;
    const size = `${Math.round(frame.view.w / frame.ui)}×${Math.round(frame.view.h / frame.ui)}`;
    // A resized canvas starts afresh too: spots found for another size can be far off.
    const jump = frame.data !== data || moved < 0 || moved > JUMP_TICKS || size !== lastSize;
    lastSize = size;
    if (frame.data !== data) {
      data = frame.data;
      facts = roundFacts(data);
      slots = new Map(roundPlayers(data.frames).map((p) => [p.steamId, String(p.slot)]));
    }
    lastTick = frame.tick;
    if (!jump) return moved / TICK_RATE;
    labels.reset();
    timers.reset();
    nudges.clear();
    bombClock.reset();
    return 0;
  }

  function setUp(): { text: LabelType; fonts: Paint["fonts"] } {
    if (!fonts || !text) {
      fonts = { sans: pageFont("sans"), mono: pageFont("mono") };
      const type = new LabelType(fonts);
      text = type;
      lower = document.documentElement.lang === "en" ? "Lower" : "Dół";
      display = pageFont("display");
      if (document.fonts.status !== "loaded") void document.fonts.ready.then(() => {
          type.clear();
          labels.reset();
        });
    }
    return { text, fonts };
  }

  function draw(ctx: CanvasRenderingContext2D, frame: SceneFrame) {
    const dt = step(frame);
    const kit = setUp();
    const round = facts ?? roundFacts(frame.data);
    const { ui, tick, layers, selected, mistake } = frame;
    const small = frame.labels === "small";
    const radar = background(ctx);

    ctx.save();
    // From here on one unit is one CSS pixel.
    ctx.scale(ui, ui);
    const at = (x: number, y: number, z?: number): Point => {
      const p = project(x, y, z);
      return { x: p.x / ui, y: p.y / ui };
    };
    const paint: Paint = { ctx, tick, at, perUnit: stagePerUnit / ui, small, pulse: frame.pulse !== false, fonts: kit.fonts };
    const view = { x: frame.view.x / ui, y: frame.view.y / ui, w: frame.view.w / ui, h: frame.view.h / ui };
    const inView = (p: Point) =>
      p.x > view.x - VIEW_MARGIN_PX && p.x < view.x + view.w + VIEW_MARGIN_PX && p.y > view.y - VIEW_MARGIN_PX && p.y < view.y + view.h + VIEW_MARGIN_PX;

    const r = tokenRadius(small);
    const fallen = new Set(round.deaths.filter((k) => k.tick <= tick).map((k) => k.victimSteamId));
    const alive = playersAt(frame.data.frames, tick).filter((p) => p.isAlive && !fallen.has(p.steamId));
    const byId = new Map(alive.map((p) => [p.steamId, p]));
    const clouds = cloudsAt(paint, frame.data.grenadeEvents);

    const sign = drawFloorLabel(ctx, options.map, lower, 1, { k: STAGE_SIZE / (options.map?.width ?? STAGE_SIZE) / ui, px: 12 });

    const bomb = bombAt(frame.data.bombEvents, tick);
    const letters: Circle[] = [];
    for (const [letter, c] of Object.entries(frame.data.sites ?? {})) {
      // The bomb carries its site's letter.
      if (bomb && bomb.plant.site === letter && bomb.end?.type !== "EXPLODED") continue;
      const p = at(c.x, c.y, c.z);
      const size = small ? 26 : 36;
      letters.push({ ...p, r: size * 0.36 });
      ctx.font = `700 ${size}px ${display}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = alpha(C.textPrimary, 0.32);
      ctx.fillText(letter, p.x, p.y);
    }

    // Under the players.
    const watched = selected ? byId.get(selected) : undefined;
    if (watched && layers.sight && blindLeft(round, watched.steamId, tick) < BLIND_CONE) drawCone(paint, watched, clouds, radar?.mask ?? null, ui);
    if (layers.grenades) drawClouds(paint, clouds, round);
    const planted = drawBomb(paint, bomb);
    const bodies = drawDeaths(paint, round, r, selected);
    const blocks: Circle[] = bodies.map(({ x, y, r }) => ({ x, y, r }));
    for (const { from } of bodies) if (from) blocks.push({ x: from.x, y: from.y, r: 5 });
    // Nicks keep off the lower floor's name.
    if (sign) for (let x = sign.x + 6; x < sign.x + sign.w; x += 8) blocks.push({ x, y: sign.y + sign.h / 2, r: 8 });
    if (planted.space) blocks.push(planted.space);
    if (layers.grenades) {
      drawFlights(paint, frame.data.grenadeEvents, round, blocks);
      drawBlasts(paint, frame.data.grenadeEvents);
    }
    if (frame.under) {
      ctx.save();
      ctx.scale(1 / ui, 1 / ui);
      frame.under(ctx);
      ctx.restore();
    }
    const culprit = mistake ? byId.get(mistake.steamId) : undefined;
    const target = mistake?.targetSteamId ? byId.get(mistake.targetSteamId) : undefined;
    if (mistake && culprit && target) drawMistakeLine(paint, mistake, culprit, target, r);

    /** Room the rings around a token take, for its label. */
    const ringWidth = (id: string): number => {
      if (mistake && mistakeStrength(mistake, tick) > 0 && (id === mistake.steamId || (culprit && id === target?.steamId))) return 12;
      if (blindLeft(round, id, tick) > 0) return 6;
      return id === selected ? 4 : 0;
    };

    // Players, the selected one on top.
    const tokens = placeTokens(alive, at, inView, r, bodies, dt);
    tokens.sort((a, b) => Number(a.p.steamId === selected) - Number(b.p.steamId === selected));
    for (const t of tokens) {
      if (mistake && t.p.steamId === mistake.steamId) drawMistakeRing(paint, mistake, t, r);
      drawToken(paint, t, t.p.steamId === selected, blindLeft(round, t.p.steamId, tick));
    }
    for (const t of tokens) drawSlot(paint, t, slots.get(t.p.steamId) ?? "");
    const wrong = mistake && tokens.find((t) => t.p.steamId === mistake.steamId);
    const badge = wrong && drawMistakeBadge(paint, mistake, wrong, r, tokens);
    if (badge) blocks.push(badge);
    drawShotOrigins(paint, bodies, tokens);

    if (layers.grenades) {
      const taken: Circle[] = [...tokens.map(({ x, y }) => ({ x, y, r })), ...blocks];
      const before = taken.length;
      drawTimers(paint, clouds, taken, timers, dt, view);
      blocks.push(...taken.slice(before));
    }
    if (planted.ticking) {
      const taken = [...tokens, ...blocks.filter((b) => b !== planted.space)];
      const clock = bombClock.draw(paint, planted.ticking, taken, dt);
      if (clock) blocks.push(clock);
    }

    shown = { tokens, labels: [], ui };
    if (frame.labels !== "off") {
      const nick = nickLimit(small, mapWidth / ui);
      const texts = new Map<string, LabelText>();
      const items: LabelItem[] = [];
      const add = (id: string, p: Circle, t: LabelText, more?: Pick<LabelItem, "look" | "optional">) => {
        texts.set(id, t);
        items.push({ id, x: p.x, y: p.y, r: p.r, w: t.w, h: t.h, ...more });
      };
      const lying = bodies.filter((b) => b.fresh && inView(b));
      for (const b of lying) {
        const name = round.nameOf.get(b.kill.victimSteamId) ?? b.kill.victimName;
        add(b.kill.victimSteamId, b, kit.text.layout(ctx, { name, health: 0, weapon: "" }, "nick", nick), { optional: true });
      }
      for (const t of tokens) {
        const mode = t.p.steamId === selected && (!small || frame.selectedInFull) ? "full" : "small";
        add(t.p.steamId, { x: t.x, y: t.y, r: r + ringWidth(t.p.steamId) }, kit.text.layout(ctx, { name: t.p.name, health: t.p.health, weapon: shortWeapon(t.p.weapon) }, mode, nick), t.p === watched && layers.sight ? { look: (-t.p.yaw * Math.PI) / 180 } : undefined);
      }
      for (const c of frame.covers ?? []) blocks.push({ x: view.x + c.x, y: view.y + c.y, r: c.r });
      const spots = labels.place(
        {
          items,
          first: selected,
          blocks,
          others: bodies.filter((b) => !b.fresh),
          soft: layers.grenades ? [...letters, ...clouds] : letters,
          view,
          lines: killLines(paint, round, tick),
          future: () => LOOK_AHEAD_S.map((s) => futureSpots(frame.data, tick + s * TICK_RATE, at, lying)),
          futureLines: () => LOOK_AHEAD_S.map((s) => killLines(paint, round, tick + s * TICK_RATE)),
        },
        dt
      );
      const close = crowded(items);
      const looks = items.map((i): LabelLook => ({
        color: sideColor(round.sideOf.get(i.id)),
        anchor: i,
        health: byId.get(i.id)?.health ?? 0,
        selected: i.id === selected,
        inCrowd: close.has(i.id),
      }));
      items.forEach((i, n) => {
        const box = spots.get(i.id);
        if (box) drawLeader(paint, box, looks[n]);
      });
      items.forEach((i, n) => {
        const box = spots.get(i.id);
        const t = texts.get(i.id);
        if (!box || !t) return;
        drawLabel(paint, kit.text, t, box, looks[n]);
        if (byId.has(i.id)) shown?.labels.push({ id: i.id, ...box });
      });
    }
    ctx.restore();
  }

  /** Tokens in view, pushed off each other and off bodies. */
  function placeTokens(alive: PlayerSnapshot[], at: Paint["at"], inView: (p: Point) => boolean, r: number, bodies: Body[], dt: number): Token[] {
    const tokens: Token[] = [];
    for (const p of alive) {
      const c = at(p.x, p.y, p.z);
      if (inView(c)) tokens.push({ p, ...c, x0: c.x, y0: c.y, r });
    }
    spreadTokens(tokens, r, bodies);
    for (const t of tokens) {
      const e = nudges.to(t.p.steamId, t.x - t.x0, t.y - t.y0, dt);
      t.x = t.x0 + e.x;
      t.y = t.y0 + e.y;
    }
    return tokens;
  }

  return {
    draw,
    hit: (x, y) => {
      if (!shown) return null;
      const px = x / shown.ui;
      const py = y / shown.ui;
      let best: string | null = null;
      let reach = HIT_PX;
      for (const t of shown.tokens) {
        const d = Math.hypot(t.x - px, t.y - py);
        if (d <= reach) {
          reach = d;
          best = t.p.steamId;
        }
      }
      if (best && reach <= tokenRadius(false) + 4) return best;
      const label = shown.labels.find((l) => px >= l.x && px <= l.x + l.w && py >= l.y && py <= l.y + l.h);
      return label?.id ?? best;
    },
  };
}

/** Where everybody alive will be at `tick`; bodies stay. */
function futureSpots(data: RoundData, tick: number, at: Paint["at"], bodies: Body[]): Map<string, Point> {
  const out = new Map<string, Point>();
  for (const p of playersAt(data.frames, tick)) if (p.isAlive) out.set(p.steamId, at(p.x, p.y, p.z));
  for (const b of bodies) out.set(b.kill.victimSteamId, { x: b.x, y: b.y });
  return out;
}

/**
 * Paints the map. Scaling a 2048 px image costs more than everything else in
 * the frame together (without a graphics card), so while the camera stands
 * still a copy at the canvas's own resolution is used.
 */
function createBackground({ radar, mapName }: SceneOptions): (ctx: CanvasRenderingContext2D) => PreparedRadar | null {
  const prepared = radar && typeof document !== "undefined" ? prepareRadar(radar) : null;
  let copy: CanvasRenderingContext2D | null = null;
  let copyKey = "";
  let lastKey = "";

  const paintMap = (ctx: CanvasRenderingContext2D) => {
    if (prepared) {
      ctx.imageSmoothingQuality = "low";
      ctx.drawImage(ctx.getTransform().a > 1.2 ? prepared.image : prepared.half, 0, 0, STAGE_SIZE, STAGE_SIZE);
    } else drawGrid(ctx, mapName);
  };
  const clear = (ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = C.canvas;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  };

  return (ctx) => {
    const { width, height } = ctx.canvas;
    const m = ctx.getTransform();
    const key = [width, height, m.a, m.d, m.e, m.f].map((v) => Math.round(v * 1000)).join();
    if (key === lastKey && key !== copyKey) {
      copy ??= document.createElement("canvas").getContext("2d", { alpha: false });
      if (copy) {
        copy.canvas.width = width;
        copy.canvas.height = height;
        clear(copy);
        copy.setTransform(m);
        paintMap(copy);
        copyKey = key;
      }
    }
    lastKey = key;
    if (copy && copyKey === key) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(copy.canvas, 0, 0);
      ctx.restore();
    } else {
      clear(ctx);
      paintMap(ctx);
    }
    return prepared;
  };
}

/** Shown while the radar loads and for maps without one. */
function drawGrid(ctx: CanvasRenderingContext2D, mapName: string) {
  ctx.save();
  ctx.strokeStyle = C.axis;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 16; i++) {
    const v = (i / 16) * STAGE_SIZE;
    ctx.moveTo(v, 0);
    ctx.lineTo(v, STAGE_SIZE);
    ctx.moveTo(0, v);
    ctx.lineTo(STAGE_SIZE, v);
  }
  ctx.stroke();
  ctx.fillStyle = C.surface4;
  ctx.font = `700 60px ${pageFont("display")}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(mapName.toUpperCase(), STAGE_SIZE / 2, STAGE_SIZE / 2);
  ctx.restore();
}
