/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
import { decodeRoundTicks, type ReplaySample } from "@/lib/replay/round-ticks";
import { aimError } from "@/lib/analysis/aim";
import { normalizeWeapon, WEAPON_MAX_SPEED } from "@/lib/analysis/movement";
export { aimError, normalizeWeapon, WEAPON_MAX_SPEED };
export const prisma = new PrismaClient();
export type P = ReplaySample;
export interface Fr { tick: number; m: Map<string, P> }
export interface Rd { id: string; matchId: string; src: string; map: string; number: number; frames: Fr[]; kills: any[]; dmg: any[]; shots: any[]; nades: any[]; bombs: any[]; reloads: any[]; startTick: number }
export const TYPES = ["crosshair", "overflick", "reaction", "dry_peek", "reload"];
export async function load() {
  const mm = await prisma.$queryRawUnsafe<any[]>(`select id,src,map,pr::int pr from mm order by id`);
  const rounds: Rd[] = [];
  for (const m of mm) {
    const rs = await prisma.round.findMany({ where: { matchId: m.id }, orderBy: { number: "asc" }, include: { ticks: true, kills: { orderBy: { tick: "asc" } }, damages: { orderBy: { tick: "asc" } }, shots: { orderBy: { tick: "asc" } }, grenades: true, bombs: true, reloads: true } });
    for (const r of rs) {
      const fr = r.ticks ? decodeRoundTicks({ ...r.ticks, data: new Uint8Array(r.ticks.data) }) : [];
      rounds.push({ id: r.id, matchId: m.id, src: m.src, map: m.map, number: r.number, startTick: r.startTick, frames: fr.map((f) => ({ tick: f.tick, m: new Map(f.players.map((p) => [p.steamId, p])) })), kills: r.kills, dmg: r.damages, shots: r.shots, nades: r.grenades, bombs: r.bombs, reloads: r.reloads });
    }
  }
  const fs = await prisma.finding.findMany({ where: { type: { in: TYPES } }, orderBy: { id: "asc" } });
  const rOf = (f: { matchId: string; roundNumber: number }) => rounds.find((r) => r.matchId === f.matchId && r.number === f.roundNumber)!;
  const pr = { pub: mm.filter((m) => m.src !== "pro").reduce((a, m) => a + m.pr, 0), pro: mm.filter((m) => m.src === "pro").reduce((a, m) => a + m.pr, 0) };
  return { mm, rounds, fs, rOf, pr };
}
export const at = (r: Rd, tick: number) => { let a = 0; for (let i = 0; i < r.frames.length; i++) { if (r.frames[i].tick <= tick) a = i; else break; } return a; };
// RoundTicks.vel jest 4x za duże (patrz aim-predkosc.ts), stąd /4
export const sp = (p?: P) => (p ? Math.hypot(p.velX, p.velY) / 4 : 0);
export const d3 = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const seesI = (r: Rd, i: number, o: string, t: string) => !!r.frames[i]?.m.get(t)?.spottedBy?.includes(o);
export function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
export function sample<T>(xs: T[], n: number, seed: number): T[] { const r = rng(seed), a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); }
