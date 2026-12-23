/** Deaths, the bomb and the mistake marker of the replay scene. */
import { BOMB_S } from "@/lib/replay/clock";
import { TICK_RATE, type KillEvent, type PlayerSnapshot, type ReplayBombEvent } from "@/lib/replay/types";
import { CANVAS_COLORS as C, alpha, mix, sideColor } from "./palette";
import { bombAt, type RoundFacts } from "./scene-round";
import { TAU, c4Icon, casedLine, circle, dial, levelsDiffer, monoText, pill, type Paint } from "./scene-shapes";
import type { Circle, Point } from "./spread";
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

function killLine(p: Paint, facts: RoundFacts, k: KillEvent, body: Circle, strength: number): Body["from"] {
  // Falls, the bomb and own grenades have no killer to point at.
  if (!k.attackerSteamId || k.attackerSteamId === k.victimSteamId) return null;
  const color = sideColor(facts.sideOf.get(k.attackerSteamId));
  const from = { ...p.at(k.attackerX, k.attackerY, k.attackerZ), color, alpha: strength };
  if (levelsDiffer(p, k.victimX, k.victimY, k.attackerZ, k.victimZ)) return from;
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

/** A dot where the killer stood, over the tokens. */
export function drawShotOrigins(p: Paint, bodies: Body[]) {
  const { ctx } = p;
  for (const { from } of bodies) {
    if (!from) continue;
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

/** Planted bomb: the site and the seconds to the blast. Defused: the site in CT blue. Returns the space it takes. */
export function drawBomb(p: Paint, bombs: ReplayBombEvent[], players: Point[]): Circle | null {
  const state = bombAt(bombs, p.tick);
  if (!state || state.end?.type === "EXPLODED") return null;
  const { ctx } = p;
  const { plant, end } = state;
  const at = p.at(plant.x, plant.y, plant.z);
  const left = end ? 0 : Math.max(0, BOMB_S - (p.tick - plant.tick) / TICK_RATE);
  const color = end ? C.ct : left <= 10 ? C.mistake : C.t;
  const k = p.small ? 0.8 : 1;
  const r = 17 * k;

  circle(ctx, at.x, at.y, r);
  ctx.fillStyle = alpha(C.canvas, 0.7);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = alpha(color, end ? 1 : 0.25);
  ctx.stroke();
  if (!end) {
    dial(ctx, at.x, at.y, r, left / BOMB_S);
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  if (plant.site) {
    pill(ctx, at.x - 11 * k, at.y - 9 * k, 22 * k, 18 * k, color);
    monoText(p, plant.site, at.x, at.y + 1, 15 * k, C.canvas, 800);
  } else c4Icon(ctx, at.x, at.y, 9 * k, color);
  if (end) return { ...at, r: r + 2 };

  // Seconds under the bomb, above when somebody stands there.
  const crowded = players.some((q) => Math.abs(q.x - at.x) < 24 && q.y - at.y > 4 && q.y - at.y < r + 30);
  const w = 24 * k + 2;
  const h = 17 * k + 1;
  const top = crowded ? at.y - r - h - 1 : at.y + r + 1;
  pill(ctx, at.x - w / 2, top, w, h, alpha(C.canvas, 0.85));
  monoText(p, String(Math.ceil(left)), at.x, top + h / 2 + 0.5, 13 * k, color);
  return { x: at.x, y: at.y + (crowded ? -6 : 6), r: r + 8 };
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

/** Ring and "!" on the player who made the mistake. Returns the badge's space. */
export function drawMistakeRing(p: Paint, m: Mistake, at: Point, tokenR: number): Circle | null {
  const strength = mistakeStrength(m, p.tick);
  if (strength <= 0) return null;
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
  const badge = { x: at.x + (tokenR + 9) * 0.75, y: at.y - (tokenR + 9) * 0.75, r: 8 };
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
