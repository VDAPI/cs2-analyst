/* eslint-disable */
// @ts-nocheck
/** Wspólne: wczytanie meczów + kontekst momentu. Tylko SELECT. */
import { PrismaClient } from "/home/user/cs2-analyst/node_modules/@prisma/client";
import { decodeRoundTicks, type ReplayFrame, type ReplaySample } from "/home/user/cs2-analyst/src/lib/replay/round-ticks";
import { analyzeTactics, frameAt as fa, type TacticsInput, type TacticsFrame } from "/home/user/cs2-analyst/src/lib/analysis/tactics";
import { loadTacticsInput } from "/home/user/cs2-analyst/src/lib/analysis/persist-tactics";
import { getMapPlaces } from "/home/user/cs2-analyst/src/lib/analysis/persist-utility";
import { getPlaceLookup } from "/home/user/cs2-analyst/src/lib/analysis/persist-utility";
export const prisma = new PrismaClient();
export const TR = 64;
export type V = { x: number; y: number; z: number };
export const dist = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const d2 = (a: V, b: V) => Math.hypot(a.x - b.x, a.y - b.y);
export const TYPES = ["untraded_death","missed_trade","entry_death","lurk_death","postplant_death","retake_solo","clutch_decision","early_rotation","isolated_aggression","predictable_position"];
export interface R { id: string; number: number; startTick: number; endTick: number; winner: "CT"|"T"; winReason: string; frames: ReplayFrame[];
  kills: any[]; damages: any[]; shots: any[]; grenades: any[]; reloads: any[]; bombs: any[]; deathTick: Map<string, number>; }
export interface M { id: string; map: string; src: string; pr: number; rounds: Map<number, R>; name: Map<string, string>; place: (p: V) => string; nav: Nav }
export async function load(): Promise<M[]> {
  const mm = await prisma.$queryRawUnsafe<any[]>(`select id, map, src, pr::int as pr from mm order by id`);
  const out: M[] = [];
  for (const m of mm) {
    const rs = await prisma.round.findMany({ where: { matchId: m.id }, orderBy: { number: "asc" }, include: { ticks: true, kills: true, damages: true, shots: true, grenades: { omit: { trajectory: true } }, reloads: true, bombs: true } as any }) as any[];
    const pl = await prisma.matchPlayer.findMany({ where: { matchId: m.id }, select: { steamId: true, name: true } });
    const rounds = new Map<number, R>();
    for (const r of rs) {
      const by = (a: any, b: any) => a.tick - b.tick;
      for (const k of ["kills","damages","shots","grenades","reloads","bombs"]) r[k].sort(by);
      const deathTick = new Map<string, number>();
      for (const k of r.kills) if (!deathTick.has(k.victimSteamId)) deathTick.set(k.victimSteamId, k.tick);
      rounds.set(r.number, { ...r, frames: r.ticks ? decodeRoundTicks({ ...r.ticks, data: new Uint8Array(r.ticks.data) }) : [], deathTick });
    }
    out.push({ ...m, rounds, name: new Map(pl.map((p) => [p.steamId, p.name])), place: await (async () => { const f = await getPlaceLookup(prisma, m.map); return (p: V) => f(p) ?? "?"; })(), nav: null as any });
  }
  for (const map of new Set(out.map((m) => m.map))) {
    const nav = new Nav(out.filter((m) => m.map === map));
    for (const m of out) if (m.map === map) m.nav = nav;
  }
  return out;
}
export const at = (r: R, tick: number) => fa(r.frames as any, tick) as unknown as ReplayFrame | null;
export const pl = (r: R, id: string, tick: number): ReplaySample | null => at(r, tick)?.players.find((p) => p.steamId === id) ?? null;
/** Sekundy oślepienia, które zostały (flashDuration = pełny czas ostatniego flasha, stała do następnego). */
export function blindLeft(r: R, id: string, tick: number): number {
  const fr = r.frames; let i = fr.findIndex((f) => f.tick > tick); i = (i < 0 ? fr.length : i) - 1;
  if (i < 0) return 0;
  const cur = fr[i].players.find((p) => p.steamId === id)?.flashDuration ?? 0;
  if (cur <= 0) return 0;
  let j = i; while (j > 0 && Math.abs((fr[j - 1].players.find((p) => p.steamId === id)?.flashDuration ?? 0) - cur) < 0.02) j--;
  return Math.max(0, cur - (tick - fr[j].tick) / TR);
}
/** Czy dym zasłania odcinek a–b w tym ticku (2D, promień 140, 18 s). */
export function smokeBetween(r: R, a: V, b: V, tick: number): boolean {
  return r.grenades.some((g) => {
    if (g.grenadeType !== "SMOKE" || tick < g.tick || tick > g.tick + 18 * TR) return false;
    const c = { x: g.landPosX, y: g.landPosY, z: g.landPosZ };
    if (Math.abs(c.z - (a.z + b.z) / 2) > 250) return false;
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / L));
    return Math.hypot(a.x + t * dx - c.x, a.y + t * dy - c.y) < 140;
  });
}
/** Siatka przejść z realnego ruchu graczy (wszystkie mecze na mapie): komórki 64×64×96 u, krawędzie = przejścia między klatkami. */
export class Nav {
  adj = new Map<string, Map<string, number>>(); c = new Map<string, V>();
  static key = (p: V) => `${Math.floor(p.x / 64)},${Math.floor(p.y / 64)},${Math.floor(p.z / 96)}`;
  constructor(ms: M[]) {
    for (const m of ms) for (const r of m.rounds.values()) {
      const prev = new Map<string, ReplaySample>();
      for (const f of r.frames) for (const p of f.players) {
        if (!p.isAlive) { prev.delete(p.steamId); continue; }
        const q = prev.get(p.steamId); prev.set(p.steamId, p);
        const k = Nav.key(p);
        if (!this.c.has(k)) this.c.set(k, { x: (Math.floor(p.x / 64) + .5) * 64, y: (Math.floor(p.y / 64) + .5) * 64, z: p.z });
        if (!q) continue; const j = Nav.key(q); if (j === k) continue;
        if (dist(p, q) > 60) continue; // teleport
        const w = Math.max(20, d2(this.c.get(j)!, this.c.get(k)!));
        for (const [a, b, dz] of [[j, k, p.z - q.z], [k, j, q.z - p.z]] as const) { if (dz > 40) continue; let s = this.adj.get(a); if (!s) this.adj.set(a, s = new Map()); if (!s.has(b)) s.set(b, w); }
      }
    }
    // sąsiednie komórki na tym samym poziomie, obie odwiedzone: łączymy (mała luka w danych)
    for (const [k, v] of this.c) { const [x, y, z] = k.split(",").map(Number);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { if (!dx && !dy) continue; const n = `${x + dx},${y + dy},${z}`; const w = this.c.get(n);
        if (w && Math.abs(w.z - v.z) < 20) { let s = this.adj.get(k); if (!s) this.adj.set(k, s = new Map()); if (!s.has(n)) s.set(n, 64 * Math.hypot(dx, dy)); } } }
  }
  near(p: V): string | null { const k = Nav.key(p); if (this.c.has(k)) return k; let b: string | null = null, bd = 160; for (const [q, v] of this.c) { const d = dist(v, p); if (d < bd) { bd = d; b = q; } } return b; }
  /** Długość drogi od a do b (u), null gdy brak. */
  path(a: V, b: V, max = 4000): number | null {
    const s = this.near(a), t = this.near(b); if (!s || !t) return null; if (s === t) return dist(a, b);
    const D = new Map([[s, 0]]); const h: [number, string][] = [[0, s]];
    const up = (x: [number, string]) => { h.push(x); let i = h.length - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
    const pop = () => { const r = h[0], l = h.pop()!; if (h.length) { h[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[i][0] <= h[c][0]) break; [h[c], h[i]] = [h[i], h[c]]; i = c; } } return r; };
    while (h.length) { const [d, k] = pop(); if (k === t) return Math.max(dist(a, b), d); if (d > max) return null; if (d > (D.get(k) ?? 1e9)) continue;
      for (const [n, w] of this.adj.get(k) ?? []) { const e = d + w; if (e < (D.get(n) ?? 1e9)) { D.set(n, e); up([e, n]); } } }
    return null;
  }
}
/** Deterministyczne losowanie (mulberry32). */
export function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function sample<T>(xs: T[], n: number, seed: number): T[] { const r = rng(seed), a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); }
export { loadTacticsInput, analyzeTactics, getMapPlaces };
export type { TacticsInput, TacticsFrame, ReplaySample, ReplayFrame };
import { freezeEndTick } from "/home/user/cs2-analyst/src/lib/analysis/tactics";
export const freezeEnd = (r: R) => freezeEndTick(r as any, TR);
