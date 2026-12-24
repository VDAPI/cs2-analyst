/** Smokes, fires, throws, blasts and the view cone of the replay scene. */
import { TICK_RATE, type PlayerSnapshot, type ReplayGrenadeEvent } from "@/lib/replay/types";
import { CANVAS_COLORS as C, alpha, grenadeStyle, mix, sideColor } from "./palette";
import { castCone, type ConeSmoke, type FloorMask } from "./floor-mask";
import { cloudTicks, type RoundFacts } from "./scene-round";
import { circle, casedLine, cloudSprite, dial, grenadeIcon, levelsDiffer, monoText, pill, type Paint } from "./scene-shapes";
import type { Rect } from "./labels";
import type { Circle, TimerLayout } from "./spread";

/** Radii in game units. */
export const SMOKE_U = 144;
const FIRE_U = 130;
/** How far the drawn cone reaches, in game units. */
const CONE_U = 1400;
const BLAST_TICKS = TICK_RATE / 2;
/** A smoke thins out and a fire dies down in their last moments. */
const FADE_S = 0.8;
const FIRE = grenadeStyle("MOLOTOV").line;

/** A cloud opens to its full size in about half a second. */
const grown = (elapsed: number) => Math.min(1, 0.35 + elapsed / 40);

export interface Cloud extends Circle {
  id: string;
  type: ReplayGrenadeEvent["type"];
  seconds: number;
  left: number;
  /** 1, falling to 0 at the very end. */
  strength: number;
  thrower: string;
}

export function cloudsAt(p: Paint, grenades: ReplayGrenadeEvent[]): Cloud[] {
  const out: Cloud[] = [];
  for (const g of grenades) {
    const total = cloudTicks(g);
    const elapsed = p.tick - g.tick;
    if (elapsed < 0 || elapsed >= total) continue;
    out.push({
      ...p.at(g.landX, g.landY, g.landZ),
      r: (g.type === "SMOKE" ? SMOKE_U : FIRE_U) * p.perUnit * grown(elapsed),
      id: g.id,
      type: g.type,
      seconds: Math.ceil((total - elapsed) / TICK_RATE),
      left: 1 - elapsed / total,
      strength: Math.min(1, (total - elapsed) / (FADE_S * TICK_RATE)),
      thrower: g.throwerSteamId,
    });
  }
  return out;
}

export function drawClouds(p: Paint, clouds: Cloud[], facts: RoundFacts) {
  const { ctx } = p;
  for (const c of clouds) {
    const smoke = c.type === "SMOKE";
    const body = smoke
      ? cloudSprite("smoke", mix(grenadeStyle("SMOKE").line, 0.8, C.textPrimary), [C.textPrimary, C.textSecondary, grenadeStyle("SMOKE").line], 22)
      : cloudSprite("fire", FIRE, [C.t, FIRE, C.t, C.mistake, FIRE], 26);
    ctx.globalAlpha = c.strength * (smoke ? 0.8 : p.pulse ? 0.66 + 0.08 * Math.sin(p.tick * 0.35 + c.x) : 0.66);
    ctx.drawImage(body, c.x - c.r, c.y - c.r, 2 * c.r, 2 * c.r);
    ctx.globalAlpha = c.strength;
    circle(ctx, c.x, c.y, c.r);
    ctx.lineWidth = 2;
    ctx.strokeStyle = alpha(C.canvas, 0.55);
    ctx.stroke();
    dial(ctx, c.x, c.y, c.r, c.left);
    ctx.strokeStyle = sideColor(facts.sideOf.get(c.thrower));
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/** Seconds left on every cloud; adds the badges to `taken`. */
export function drawTimers(p: Paint, clouds: Cloud[], taken: Circle[], layout: TimerLayout, dt: number, view: Rect) {
  const size = p.small ? 10.5 : 12;
  for (const c of clouds) {
    // With the unit: a bare number would read as a player's.
    const label = `${c.seconds}s`;
    const w = size * 0.62 * label.length + 6;
    const h = size + 3;
    // Around a cloud smaller than the plate there'd be nowhere to go: smokes side by side would hide each other's seconds.
    const at = layout.place(c.id, { x: c.x, y: c.y, r: Math.max(c.r, w * 0.65) }, w, h, taken, dt);
    if (at.x < view.x + w / 2 || at.x > view.x + view.w - w / 2 || at.y < view.y + h / 2 || at.y > view.y + view.h - h / 2) continue;
    // No room in a crowd: the ring still runs down, a player's number under the plate would be lost.
    if (taken.some((t) => Math.abs(t.x - at.x) < w / 2 + t.r * 0.4 && Math.abs(t.y - at.y) < h / 2 + t.r * 0.4)) continue;
    // Straight on the cloud where it fits, on a plate where it had to move off somebody.
    const inside = Math.hypot(Math.abs(at.x - c.x) + w / 2, Math.abs(at.y - c.y) + h / 2) <= c.r;
    if (!inside) pill(p.ctx, at.x - w / 2, at.y - h / 2, w, h, alpha(C.canvas, 0.86));
    monoText(p, label, at.x, at.y + 0.5, size, inside && c.strength > 0.6 ? C.canvas : c.type === "SMOKE" ? C.textPrimary : FIRE);
    taken.push({ ...at, r: w / 2 });
  }
}

/**
 * Grenades in the air, from the throw to the blast. The straight line says
 * from where to where; its solid part is the time gone, not the flight path.
 * On a two-level map the line stops where the grenade leaves the level.
 */
export function drawFlights(p: Paint, grenades: ReplayGrenadeEvent[], facts: RoundFacts, taken: Circle[]) {
  const { ctx, tick } = p;
  for (const g of grenades) {
    if (g.throwTick == null || tick < g.throwTick || tick >= g.tick) continue;
    const k = (tick - g.throwTick) / Math.max(1, g.tick - g.throwTick);
    const split = levelsDiffer(p, g.landX, g.landY, g.throwZ, g.landZ);
    const from = p.at(g.throwX, g.throwY, g.throwZ);
    const land = p.at(g.landX, g.landY, g.landZ);
    const color = grenadeStyle(g.type).line;
    const side = sideColor(facts.sideOf.get(g.throwerSteamId));

    const midX = g.throwX + (g.landX - g.throwX) * (split ? Math.min(k, 0.5) : k);
    const midY = g.throwY + (g.landY - g.throwY) * (split ? Math.min(k, 0.5) : k);
    const now = p.at(midX, midY, g.throwZ);
    if (!split) {
      ctx.lineCap = "round";
      ctx.setLineDash([1, 5]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = alpha(color, 0.75);
      ctx.beginPath();
      ctx.moveTo(now.x, now.y);
      ctx.lineTo(land.x, land.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // The trail fades towards the hand; the dot is the grenade.
    const trail = ctx.createLinearGradient(from.x, from.y, now.x, now.y);
    trail.addColorStop(0, alpha(color, 0.15));
    trail.addColorStop(1, color);
    casedLine(ctx, from, now, 2.5, trail, alpha(C.canvas, 0.45));

    if (g.type === "SMOKE") {
      circle(ctx, land.x, land.y, SMOKE_U * p.perUnit);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = alpha(side, 0.8);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const r = p.small ? 8 : 10;
    circle(ctx, land.x, land.y, r);
    ctx.fillStyle = alpha(C.canvas, 0.85);
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = mix(side, 0.45);
    ctx.stroke();
    dial(ctx, land.x, land.y, r, k);
    ctx.strokeStyle = side;
    ctx.stroke();
    grenadeIcon(ctx, g.type, land.x, land.y, r / 2, color);
    if (split ? k < 0.5 : Math.hypot(now.x - land.x, now.y - land.y) > r) {
      circle(ctx, now.x, now.y, p.small ? 3 : 3.5);
      ctx.fillStyle = C.textPrimary;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = C.canvas;
      ctx.stroke();
    }
    taken.push({ ...land, r: r + 1 });
  }
}

/** HE and flash: a burst of light for half a second. */
export function drawBlasts(p: Paint, grenades: ReplayGrenadeEvent[]) {
  const { ctx } = p;
  for (const g of grenades) {
    if (g.type !== "HE" && g.type !== "FLASH") continue;
    const e = (p.tick - g.tick) / BLAST_TICKS;
    if (e < 0 || e >= 1) continue;
    const at = p.at(g.landX, g.landY, g.landZ);
    const color = grenadeStyle(g.type).line;
    const r = (p.small ? 20 : 30) * (p.pulse ? 0.4 + 0.6 * (1 - (1 - e) ** 3) : 1);
    const glow = ctx.createRadialGradient(at.x, at.y, 0, at.x, at.y, r);
    glow.addColorStop(0, alpha(C.textPrimary, 0.85 * (1 - e)));
    glow.addColorStop(0.4, alpha(color, 0.6 * (1 - e)));
    glow.addColorStop(1, alpha(color, 0));
    circle(ctx, at.x, at.y, r);
    ctx.fillStyle = glow;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = alpha(color, 0.9 * (1 - e));
    ctx.stroke();
    grenadeIcon(ctx, g.type, at.x, at.y, p.small ? 7 : 8, alpha(color, 1 - e * 0.5));
  }
}

/** What the selected player can see: ends on walls and smokes. `stagePerPx`: mask pixels per CSS pixel. */
export function drawCone(p: Paint, player: PlayerSnapshot, clouds: Cloud[], mask: FloorMask | null, stagePerPx: number) {
  const o = p.at(player.x, player.y, player.z);
  const length = CONE_U * p.perUnit;
  const smokes: ConeSmoke[] = clouds
    .filter((c) => c.type === "SMOKE")
    .map((c) => ({ x: c.x * stagePerPx, y: c.y * stagePerPx, r: c.r * stagePerPx }));
  const edge = castCone(mask, o.x * stagePerPx, o.y * stagePerPx, (-player.yaw * Math.PI) / 180, length * stagePerPx, smokes);
  if (!edge) return;
  const { ctx } = p;
  const color = sideColor(player.team);
  ctx.beginPath();
  ctx.moveTo(o.x, o.y);
  for (let i = 0; i < edge.length; i += 2) ctx.lineTo(edge[i] / stagePerPx, edge[i + 1] / stagePerPx);
  ctx.closePath();
  const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, length);
  g.addColorStop(0, alpha(color, 0.44));
  g.addColorStop(1, alpha(color, 0.12));
  ctx.fillStyle = g;
  ctx.fill();
  // The outline keeps the far, thin end visible.
  ctx.lineWidth = 1;
  ctx.lineJoin = "round";
  ctx.strokeStyle = alpha(color, 0.5);
  ctx.stroke();
}
