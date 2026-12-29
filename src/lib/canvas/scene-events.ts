/** Deaths, the bomb and the mistake marker of the replay scene. */
import { BOMB_S } from "@/lib/replay/clock";
import { TICK_RATE, type KillEvent, type PlayerSnapshot } from "@/lib/replay/types";
import type { Line } from "./labels";
import { CANVAS_COLORS as C, alpha, grenadeStyle, mix, sideColor } from "./palette";
import type { RoundFacts, bombAt } from "./scene-round";
import { TAU, c4Icon, casedLine, circle, dial, levelsDiffer, monoText, pill, type Paint } from "./scene-shapes";
import { Springs, type Circle, type Point } from "./spread";
import type { SceneFrame } from "./scene";

/** A death is loud for this long, then a small mark. */
const FRESH_S = 3;
/** The line from the killer. */
const KILL_LINE_S = 1.5;
const FADE_S = 0.4;

export interface Body extends Circle {
  kill: KillEvent;
  fresh: boolean;
  /** Where the shot came from, while the line shows. */
  from: (Point & { color: string; alpha: number }) | null;
}

/** One mark per dead player, with the killer's line while it's new. */
export function drawDeaths(p: Paint, facts: RoundFacts, tokenR: number, selected: string | null): Body[] {
  const { ctx } = p;
  const out: Body[] = [];
  for (const kill of facts.deaths) {
    if (kill.tick > p.tick) break;
    const age = (p.tick - kill.tick) / TICK_RATE;
    const fresh = age < FRESH_S;
    const color = sideColor(facts.sideOf.get(kill.victimSteamId));
    const at = p.at(kill.victimX, kill.victimY, kill.victimZ);
    const r = tokenR * (fresh ? 1.05 : 0.82);
    const body: Body = { ...at, r, kill, fresh, from: null };
    out.push(body);
    if (age < KILL_LINE_S) body.from = killLine(p, facts, kill, body, Math.min(1, (KILL_LINE_S - age) / FADE_S));

    circle(ctx, at.x, at.y, r);
    if (fresh) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = C.canvas;
      ctx.stroke();
    }
    ctx.fillStyle = fresh ? C.mistake : mix(color, 0.16);
    ctx.fill();
    ctx.lineWidth = fresh ? 3 : 1.5;
    ctx.strokeStyle = kill.victimSteamId === selected ? C.accent : fresh ? color : alpha(color, 0.75);
    ctx.stroke();
    const s = r * 0.42;
    ctx.beginPath();
    ctx.moveTo(at.x - s, at.y - s);
    ctx.lineTo(at.x + s, at.y + s);
    ctx.moveTo(at.x + s, at.y - s);
    ctx.lineTo(at.x - s, at.y + s);
    ctx.lineCap = "round";
    ctx.lineWidth = fresh ? 3 : 2.2;
    ctx.strokeStyle = fresh ? C.canvas : alpha(color, 0.9);
    ctx.stroke();
    ctx.lineCap = "butt";
  }
  return out;
}

/** Falls, the bomb and own grenades have no killer to point at. */
const hasKiller = (k: KillEvent) => !!k.attackerSteamId && k.attackerSteamId !== k.victimSteamId;
/** Between two levels of the map there's no line to draw. */
const pointsAtKiller = (p: Paint, k: KillEvent) => hasKiller(k) && !levelsDiffer(p, k.victimX, k.victimY, k.attackerZ, k.victimZ);

/** The shots drawn at `tick`, for the nicks to keep off. */
export function killLines(p: Paint, facts: RoundFacts, tick: number): Line[] {
  const out: Line[] = [];
  for (const k of facts.deaths) {
    if (k.tick > tick) break;
    if (tick - k.tick >= KILL_LINE_S * TICK_RATE || !pointsAtKiller(p, k)) continue;
    const from = p.at(k.attackerX, k.attackerY, k.attackerZ);
    const to = p.at(k.victimX, k.victimY, k.victimZ);
    out.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y });
  }
  return out;
}

function killLine(p: Paint, facts: RoundFacts, k: KillEvent, body: Circle, strength: number): Body["from"] {
  if (!hasKiller(k)) return null;
  const color = sideColor(facts.sideOf.get(k.attackerSteamId));
  const from = { ...p.at(k.attackerX, k.attackerY, k.attackerZ), color, alpha: strength };
  if (!pointsAtKiller(p, k)) return from;
  const d = Math.hypot(body.x - from.x, body.y - from.y);
  if (d < body.r + 12) return from;
  const { ctx } = p;
  const ux = (body.x - from.x) / d;
  const uy = (body.y - from.y) / d;
  const tip = { x: body.x - ux * (body.r + 3), y: body.y - uy * (body.r + 3) };
  ctx.globalAlpha = strength;
  casedLine(ctx, from, { x: tip.x - ux * 4, y: tip.y - uy * 4 }, 2, color, alpha(C.canvas, 0.55));
  ctx.beginPath();
  ctx.moveTo(tip.x, tip.y);
  ctx.lineTo(tip.x - ux * 9 - uy * 5, tip.y - uy * 9 + ux * 5);
  ctx.lineTo(tip.x - ux * 9 + uy * 5, tip.y - uy * 9 - ux * 5);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 1;
  return from;
}

/** A dot where the killer stood, over the tokens; none while they are still there (it would hide their number). */
export function drawShotOrigins(p: Paint, bodies: Body[], tokens: Array<Circle & { p: PlayerSnapshot }>) {
  const { ctx } = p;
  for (const { from, kill } of bodies) {
    if (!from) continue;
    const killer = tokens.find((t) => t.p.steamId === kill.attackerSteamId);
    if (killer && Math.hypot(killer.x - from.x, killer.y - from.y) < killer.r + 4) continue;
    ctx.globalAlpha = from.alpha;
    circle(ctx, from.x, from.y, 4);
    ctx.fillStyle = from.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = C.canvas;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

const BOMB_R = { small: 15, normal: 17 };
const BLAST_S = 1.4;

/** Seconds of a ticking bomb, for `BombClock`. */
export interface TickingBomb extends Circle {
  seconds: number;
  color: string;
}

/**
 * Planted bomb: the site's letter in a ring that runs out with the time.
 * Defused: the letter in CT blue. Exploded: a blast. Drawn under the players
 * and bodies; `BombClock` adds the seconds once their places are known.
 */
export function drawBomb(p: Paint, state: ReturnType<typeof bombAt>): { space: Circle | null; ticking: TickingBomb | null } {
  if (!state) return { space: null, ticking: null };
  const { ctx, small } = p;
  const { plant, end } = state;
  const at = p.at(plant.x, plant.y, plant.z);
  if (end?.type === "EXPLODED") {
    drawExplosion(p, at, (p.tick - end.tick) / TICK_RATE / BLAST_S);
    return { space: null, ticking: null };
  }
  const left = end ? 0 : Math.max(0, BOMB_S - (p.tick - plant.tick) / TICK_RATE);
  const color = end ? C.ct : left <= 10 ? C.mistake : C.t;
  const r = small ? BOMB_R.small : BOMB_R.normal;
  const text = small ? 11 : 12;

  circle(ctx, at.x, at.y, r);
  ctx.fillStyle = alpha(C.canvas, 0.86);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = end ? color : mix(color, 0.4);
  ctx.stroke();
  if (!end) {
    dial(ctx, at.x, at.y, r, left / BOMB_S);
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  const y = end ? at.y : at.y - r * 0.36;
  if (end) pill(ctx, at.x - r * 0.62, at.y - r * 0.54, r * 1.24, r * 1.08, color);
  if (plant.site) monoText(p, plant.site, at.x, y + 0.5, end ? text + 2 : text, end ? C.canvas : color, 800);
  else c4Icon(ctx, at.x, y, 5, end ? C.canvas : color);
  return { space: { ...at, r: r + 2 }, ticking: end ? null : { ...at, r, seconds: Math.ceil(left), color } };
}

function drawExplosion(p: Paint, at: Point, t: number) {
  if (t >= 1) return;
  const { ctx } = p;
  // Fast at first, like a blast.
  const r = (p.small ? 44 : 64) * (p.pulse ? 1 - (1 - t) ** 3 : 1);
  const fire = grenadeStyle("MOLOTOV").line;
  const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, r);
  glow.addColorStop(0, alpha(grenadeStyle("FLASH").line, 0.95 * (1 - t)));
  glow.addColorStop(0.35, alpha(C.t, 0.7 * (1 - t)));
  glow.addColorStop(1, alpha(fire, 0));
  circle(ctx, at.x, at.y, r);
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = alpha(fire, 1 - t);
  ctx.stroke();
}

/** Places for the seconds outside the ring, in radii: below, above, the sides, the corners. */
const CLOCK_SPOTS: ReadonlyArray<readonly [number, number]> = [[0, 1], [0, -1], [1, 0], [-1, 0], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]];

/** The seconds to the blast: inside the ring, beside it while somebody stands or lies there. */
export class BombClock {
  /** Index in `CLOCK_SPOTS`; -1 = inside. */
  private spot = -1;
  private spring = new Springs();

  reset() {
    this.spot = -1;
    this.spring.clear();
  }

  /** Returns the space taken outside the ring. */
  draw(p: Paint, b: TickingBomb, taken: Circle[], dt: number): Circle | null {
    const size = p.small ? 11 : 12;
    const w = size * 1.24 + 8;
    const h = size + 4;
    const place = ([dx, dy]: readonly [number, number]): Point => ({ x: dx * (b.r + 3 + w / 2), y: dy * (b.r + 3 + h / 2) });
    /** How deep the seconds at `o` would sit in somebody. */
    const busy = (o: Point, room: number) =>
      taken.reduce((sum, t) => {
        const dx = Math.max(0, Math.abs(t.x - b.x - o.x) - w / 2);
        const dy = Math.max(0, Math.abs(t.y - b.y - o.y) - h / 2);
        return sum + Math.max(0, t.r + room - Math.hypot(dx, dy));
      }, 0);
    const inside = { x: 0, y: b.r * 0.36 };
    // Coming back takes more room than staying, or a step to and fro would make them jump.
    if (busy(inside, this.spot < 0 ? 0 : 3) === 0) this.spot = -1;
    else if (this.spot < 0 || busy(place(CLOCK_SPOTS[this.spot]), 0) > 1) {
      let least = Infinity;
      CLOCK_SPOTS.forEach((s, n) => {
        const depth = busy(place(s), 2);
        if (depth < least) {
          least = depth;
          this.spot = n;
        }
      });
    }
    const out = this.spot >= 0;
    const to = out ? place(CLOCK_SPOTS[this.spot]) : inside;
    const e = this.spring.to("clock", to.x, to.y, dt);
    const at = { x: b.x + e.x, y: b.y + e.y };
    if (out) pill(p.ctx, at.x - w / 2, at.y - h / 2, w, h, alpha(C.canvas, 0.86));
    monoText(p, String(b.seconds), at.x, at.y + 0.5, size, b.seconds <= 10 ? b.color : C.textPrimary);
    return out ? { ...at, r: w / 2 } : null;
  }
}

type Mistake = NonNullable<SceneFrame["mistake"]>;

const FULL_S = 0.75;
const GONE_S = 2;

/** 1 around the mistake's moment, fading to 0 two seconds away. */
export function mistakeStrength(m: Mistake, tick: number): number {
  const s = Math.abs(tick - m.tick) / TICK_RATE;
  return s <= FULL_S ? 1 : Math.max(0, 1 - (s - FULL_S) / (GONE_S - FULL_S));
}

const severityColor = (m: Mistake) => (m.severity === "high" ? C.mistake : m.severity === "medium" ? C.warning : C.accent);

/** Dashed line to the enemy the mistake was about, under the tokens. */
export function drawMistakeLine(p: Paint, m: Mistake, me: PlayerSnapshot, foe: PlayerSnapshot, tokenR: number) {
  const strength = mistakeStrength(m, p.tick);
  if (strength <= 0 || levelsDiffer(p, foe.x, foe.y, me.z, foe.z)) return;
  const a = p.at(me.x, me.y, me.z);
  const b = p.at(foe.x, foe.y, foe.z);
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const gap = tokenR + 8;
  if (d <= gap * 2) return;
  const { ctx } = p;
  const ux = (b.x - a.x) / d;
  const uy = (b.y - a.y) / d;
  ctx.globalAlpha = strength;
  for (const [width, color] of [[5, alpha(C.canvas, 0.55)], [2, severityColor(m)]] as const) {
    ctx.beginPath();
    ctx.moveTo(a.x + ux * gap, a.y + uy * gap);
    ctx.lineTo(b.x - ux * gap, b.y - uy * gap);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash([7, 5]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  circle(ctx, b.x, b.y, gap);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Ring around the player who made the mistake, under the tokens. */
export function drawMistakeRing(p: Paint, m: Mistake, at: Point, tokenR: number) {
  const strength = mistakeStrength(m, p.tick);
  if (strength <= 0) return;
  const { ctx } = p;
  const color = severityColor(m);
  const r = (tokenR + 9) * (p.pulse ? 1 + Math.sin(p.tick * 0.25) * 0.07 : 1);
  ctx.globalAlpha = strength;
  ctx.beginPath();
  ctx.arc(at.x, at.y, r, 0, TAU);
  ctx.lineWidth = 5.5;
  ctx.strokeStyle = alpha(C.canvas, 0.6);
  ctx.stroke();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Shoulders of the ring for the "!", the usual one first. */
const SHOULDERS = [[1, -1], [-1, -1], [1, 1], [-1, 1]] as const;

/** The "!" on that ring, on a shoulder where it hides nobody's number. Returns its space. */
export function drawMistakeBadge(p: Paint, m: Mistake, at: Point, tokenR: number, tokens: Point[]): Circle | null {
  const strength = mistakeStrength(m, p.tick);
  if (strength <= 0) return null;
  const { ctx } = p;
  const color = severityColor(m);
  const d = (tokenR + 9) * 0.75;
  const free = SHOULDERS.find(([x, y]) => tokens.every((t) => t === at || Math.hypot(t.x - at.x - x * d, t.y - at.y - y * d) > 8 + tokenR * 0.6));
  const [sx, sy] = free ?? SHOULDERS[0];
  const badge = { x: at.x + sx * d, y: at.y + sy * d, r: 8 };
  ctx.globalAlpha = strength;
  circle(ctx, badge.x, badge.y, badge.r);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = C.canvas;
  ctx.stroke();
  monoText(p, "!", badge.x, badge.y + 0.5, 12, C.canvas, 800);
  ctx.globalAlpha = 1;
  return badge;
}
