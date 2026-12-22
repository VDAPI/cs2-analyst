/* eslint-disable */
// @ts-nocheck
/** Dowód: demoparser2 liczy velocity = przesunięcie od poprzedniego ŻĄDANEGO ticku × 64, bez dzielenia przez odstęp. */
import * as p from "@laihoe/demoparser2"; const h: any = p; const f = process.argv[2], t0 = Number(process.argv[3]);
const all: number[] = [], every4: number[] = []; for (let t = t0; t <= t0 + 960; t++) { all.push(t); if ((t - t0) % 4 === 0) every4.push(t); }
const A = new Map((h.parseTicks(f, ["velocity_X", "velocity_Y", "velocity_Z", "X", "Y", "is_alive"], all) as any[]).map(r => [`${r.steamid}:${r.tick}`, r]));
const q: number[] = []; const va: number[] = [], vb: number[] = [];
for (const r of h.parseTicks(f, ["velocity_X", "velocity_Y", "is_alive"], every4) as any[]) { const a: any = A.get(`${r.steamid}:${r.tick}`); if (!a?.is_alive || a.velocity_X == null || r.velocity_X == null) continue; const x = Math.hypot(a.velocity_X, a.velocity_Y), y = Math.hypot(r.velocity_X, r.velocity_Y); if (x < 50 || y > 5000) continue; q.push(y / x); va.push(x); vb.push(y); }
const s = (x: number[], c: number) => [...x].sort((a, b) => a - b)[Math.floor(c * (x.length - 1))].toFixed(1);
console.log("n", q.length, "co 4 ticki / każdy tick: mediana", s(q, .5), "| prędkość każdy tick p50/p99", s(va, .5), s(va, .99), "| co 4 ticki p50/p99", s(vb, .5), s(vb, .99));
