/* eslint-disable */
// @ts-nocheck
// Symulacja wariantów. Prędkość z RoundTicks dzielona przez odstęp klatek (4). Wynik: na gracza na mecz (24 rundy).
import { writeFileSync } from "node:fs";
import { normalizeWeapon } from "../../cs2-analyst/src/lib/analysis/movement";
import { loadMatches, detect, prisma, dist, sp, maxS, teamKnew, T, type M, type R, type P } from "./dzwiek-lib";
import { fiz } from "./dzwiek-skok";
export const VERDICT: Record<string, "p" | "w" | "f"> = {}; // domyślnie fałszywy; niżej wyjątki
for (const i of ["cmxz2z70d05s57dtcy6hxia2n", "cmxz2z70l063g7dtcxs0xuv8n"]) VERDICT[i] = "p";
for (const i of ["cmxz305x204wq7dx80v5i75uk", "cmxz2zo3c03cw7dvngkwa7n7p", "cmxz2z70h05xt7dtcyiu04mms", "cmxz336ml051e7dc7f4fp6s7h", "cmxz2z70m06547dtcnl6zjnxa", "cmxz2z70505id7dtcw5mylfmb", "cmxz2z70l06387dtcxwlpi4o0"]) VERDICT[i] = "w";
export interface X { type: "noise" | "jump"; m: M; r: R; id: string; s: number; e: number; dur: number; knew: boolean; costlyOld: boolean; hitBy: string | null; hitDelay: number; seen: boolean; fired: boolean; cover: boolean; retake: boolean; real: boolean; climb: boolean; nade: boolean; minD: number; hands: number }
const SIL = /silencer|knife|grenade|flash|molotov|decoy|inc|bayonet|c4/;
export function analyse(m: M): X[] {
  const out: X[] = [];
  for (const r of m.rounds) for (const id of r.teamOf.keys()) {
    const team = r.teamOf.get(id)!, plant = r.bombs.find((b) => b.type === "PLANTED")?.tick ?? Infinity;
    const taken = r.dmg.filter((d) => d.victimSteamId === id), fight = r.dmg.filter((d) => d.victimSteamId === id || d.attackerSteamId === id).map((d) => d.tick);
    const shots = r.shots.filter((x) => x.steamId === id && !SIL.test(x.weapon)).map((x) => x.tick), mateShots = r.shots.filter((x) => x.steamId !== id && r.teamOf.get(x.steamId) === team && !/knife|bayonet|grenade|flash|molotov|decoy/.test(x.weapon));
    const flashes = r.nades.filter((g) => g.grenadeType === "FLASH" && r.teamOf.get(g.throwerSteamId) === team).map((g) => g.tick);
    const make = (type: "noise" | "jump", s: number, e: number): X => {
      const a = r.frames[s].tick, b = r.frames[e].tick, me = r.index[s].get(id)!;
      const heard = new Set<string>(); let knew = false, minD = 9999;
      for (let k = s; k <= e; k++) { const p = r.index[k].get(id)!; for (const o of r.index[k].values()) if (o.team !== team && o.isAlive) { const d = dist(p, o); if (d <= 1100) { heard.add(o.steamId); minD = Math.min(minD, d); } } }
      for (const o of heard) for (let k = s; k <= e && !knew; k += 4) if (teamKnew(r, k, team, o)) knew = true;
      let seen = false; for (let k = s; k >= 0 && r.frames[k].tick >= a - 5 * T && !seen; k--) seen = (r.index[k].get(id)?.spottedBy ?? []).some((x) => r.index[k].get(x)?.team !== team && r.index[k].get(x));
      const near = (sid: string) => { const p = r.index[s].get(sid); return !!p && dist(p, me) <= 800; };
      const cover = mateShots.some((x) => x.tick >= a - 2 * T && x.tick <= b && near(x.steamId)) || flashes.some((t) => t >= a - 1 * T && t <= b + 1 * T);
      const hit = taken.find((d) => d.tick >= a && d.tick <= b + 3 * T && heard.has(d.attackerSteamId!) && !/hegrenade|inferno|molotov|flash|smoke|decoy/.test(d.weapon));
      const f = type === "jump" ? fiz({ r, id, s } as any) : null;
      return { type, m, r, id, s, e, dur: (b - a) / T, knew, costlyOld: taken.some((d) => d.tick >= a && d.tick <= b + 4 * T), hitBy: hit?.attackerSteamId ?? null, hitDelay: hit ? (hit.tick - b) / T : 0, seen, fired: shots.some((t) => t >= a - 5 * T && t <= a) || fight.some((t) => t >= a - 5 * T && t <= a), cover, retake: team === "CT" && a >= plant, real: f ? f.jump : true, climb: f ? Math.abs(f.po1s) >= 20 : false, nade: f?.nade ?? false, minD, hands: (() => { let n = 0; for (let k = Math.max(0, s - (type === "jump" ? 8 : 0)); k <= (type === "jump" ? s + 4 : e); k++) { const p = r.index[k]?.get(id); if (p?.isAlive && !normalizeWeapon(p.weapon)) n++; } return (n * 4) / T; })() };
    };
    let s = -1, last = -1; const runs: [number, number][] = []; let lastJump = -99;
    for (let k = 0; k < r.frames.length; k++) {
      const me = r.index[k].get(id); if (!me?.isAlive) continue; const t = r.frames[k].tick;
      const nearAt = (q: number) => { const p = r.index[q]?.get(id); return !!p && [...r.index[q].values()].some((o) => o.team !== team && o.isAlive && dist(o, p) <= 1100); }; const near = nearAt(k);
      if (near && sp(me) / 4 > maxS(me.weapon) * 0.55 && !fight.some((x) => x >= t - 2 * T && x <= t)) { if (s === -1) s = k; last = k; } else if (s !== -1) { runs.push([s, last]); s = -1; }
      if ((near || nearAt(k + 2)) && k > 2 && k + 3 < r.frames.length && k - lastJump > 8) { const a = r.index[k - 1].get(id), b = r.index[k + 2].get(id); if (a?.isAlive && b?.isAlive && b.z - a.z >= 36) { lastJump = k; out.push(make("jump", near ? k : k + 2, near ? k : k + 2)); } }
    }
    if (s !== -1) runs.push([s, last]);
    out.push(...runs.filter(([a, b]) => r.frames[b].tick - r.frames[a].tick >= 0.25 * T).map(([a, b]) => make("noise", a, b)));
  }
  return out;
}
/** Skleja epizody z przerwą < 3 s i zostawia najwyżej jeden na rundę (najdroższy, potem najdłuższy). */
const onePerRound = (l: X[]) => { const m = new Map<string, X>(); for (const x of l) { const k = [x.m.id, x.r.number, x.id].join(); const o = m.get(k); const sc = (y: X) => (y.hitBy ? 100 : 0) + y.dur; if (!o || sc(x) > sc(o)) m.set(k, x); } return [...m.values()]; };
export const V: Record<string, (l: X[]) => X[]> = {
  "A naprawa prędkości": (l) => l.filter((x) => x.knew || x.costlyOld),
  "A2 A + 1 na rundę": (l) => onePerRound(l.filter((x) => x.knew || x.costlyOld)),
  "B sytuacja": (l) => onePerRound(l.filter((x) => x.knew && !x.seen && !x.fired && !x.cover && !x.retake && (x.type === "noise" ? x.dur >= 0.5 : !x.climb && !x.nade))),
  "C B + skutek": (l) => onePerRound(l.filter((x) => x.knew && !!x.hitBy && !x.seen && !x.fired && !x.cover && !x.retake && (x.type === "noise" ? x.dur >= 0.5 : !x.climb && !x.nade))),
  // broń schowana (nóż / granat / C4) w biegu przy znanym wrogu, który potem trafił z broni palnej
  "D broń schowana + traf.": (l) => onePerRound(l.filter((x) => x.knew && !!x.hitBy && x.hands >= 0.25 && !x.seen && !x.fired && !x.retake && (x.type === "noise" || (!x.climb && !x.nade)))),
  "D2 D bez wymogu trafienia": (l) => onePerRound(l.filter((x) => x.knew && x.hands >= 0.25 && !x.seen && !x.fired && !x.retake && !x.cover && (x.type === "noise" ? x.dur >= 0.5 : !x.climb && !x.nade))),
};
if (process.argv[1].endsWith("dzwiek-sym.ts")) (async () => {
  const ms = await loadMatches(), all = ms.flatMap(analyse), pr = { pro: 660, pub: 639 };
  const rows: any[] = []; for (const t of ["noise", "jump"]) rows.push(...await prisma.$queryRawUnsafe<any[]>(`select * from (select f.*, row_number() over (partition by (mm.src='pro') order by md5(f.id||'s1')) rn from "Finding" f join mm on mm.id=f."matchId" where type='${t}') x where rn<=${t === "noise" ? 15 : 12}`));
  const old = ms.flatMap(detect);
  const per = (n: number, k: "pro" | "pub") => (n / pr[k] * 24).toFixed(2);
  for (const t of ["noise", "jump"] as const) {
    const o = old.filter((x) => x.type === t); console.log(`\n== ${t} == obecnie bez limitu 40: pub ${per(o.filter((x) => !x.m.pro).length, "pub")} pro ${per(o.filter((x) => x.m.pro).length, "pro")}`);
    const l = all.filter((x) => x.type === t);
    const smp = rows.filter((f) => f.type === t);
    for (const [n, fn] of Object.entries(V)) {
      const kept = fn(l), hi = kept.filter((x) => x.hitBy).length;
      const alive = smp.filter((f) => { const e = old.find((x) => x.type === t && x.m.id === f.matchId && x.r.number === f.roundNumber && x.id === f.steamId && x.from === f.tick)!; return kept.some((x) => x.m.id === f.matchId && x.r.number === f.roundNumber && x.id === f.steamId && x.r.frames[x.s].tick <= e.endTick + 0.5 * T && x.r.frames[x.e].tick >= e.from - 0.5 * T); });
      const c = (v: string) => `${alive.filter((f) => (VERDICT[f.id] ?? "f") === v).length}/${smp.filter((f) => (VERDICT[f.id] ?? "f") === v).length}`;
      console.log(n.padEnd(22), "pub", per(kept.filter((x) => !x.m.pro).length, "pub"), "pro", per(kept.filter((x) => x.m.pro).length, "pro"), `n=${kept.length} (pub ${kept.filter((x) => !x.m.pro).length}, pro ${kept.filter((x) => x.m.pro).length}) ze skutkiem ${hi}`, "| próbka: prawdziwe", c("p"), "wątpliwe", c("w"), "fałszywe", c("f"));
    }
    // ile odpada na kolejnych warunkach (samodzielnie, z epizodów A)
    const A = l.filter((x) => x.knew || x.costlyOld); console.log("  z A odpada osobno:", Object.entries({ "nie znał wroga": (x: X) => !x.knew, "był widziany ≤5 s": (x: X) => x.seen, "strzelał/walczył ≤5 s": (x: X) => x.fired, "osłona drużyny": (x: X) => x.cover, "retake": (x: X) => x.retake, "za krótkie <0,5 s": (x: X) => t === "noise" && x.dur < 0.5, "wejście/zejście": (x: X) => x.climb }).map(([k, f]) => `${k} ${Math.round(100 * A.filter(f).length / A.length)}%`).join(", "), "n", A.length);
  }
  // trafienia „costly”: czym i przez kogo
  const co = old.filter((x) => x.type === "noise" && x.costly); let he = 0, far = 0, own = 0;
  for (const x of co) { const d = x.r.dmg.find((d) => d.victimSteamId === x.id && d.tick >= x.r.frames[x.s].tick && d.tick <= x.endTick + 4 * T)!; const k = x.r.frames.findIndex((f) => f.tick >= d.tick); const a = x.r.index[k < 0 ? x.e : k].get(x.id), b = x.r.index[k < 0 ? x.e : k].get(d.attackerSteamId!); if (/hegrenade|inferno|molotov/.test(d.weapon)) he++; else if (d.attackerSteamId !== x.enemy) own++; else if (a && b && dist(a, b) > 1100) far++; }
  console.log(`\ncostly noise ${co.length}: pierwsze obrażenia z granatu/ognia ${he}, od innego wroga niż „słyszący” ${own}, z ponad 1100 u ${far}`);
  // duplikaty: epizody tego samego gracza w rundzie w odstępie < 3 s
  for (const t of ["noise", "jump"]) { const l = old.filter((x) => x.type === t).sort((a, b) => a.from - b.from); let dup = 0; const lastE = new Map<string, number>(); for (const x of l) { const k = [x.m.id, x.r.number, x.id].join(); if (lastE.has(k) && x.from - lastE.get(k)! < 3 * T) dup++; lastE.set(k, x.endTick); } console.log(t, "epizody", l.length, "zaczęte < 3 s po poprzednim tego gracza", dup); }
  // realny bieg w obecnych epizodach
  let none = 0, half = 0; const N = old.filter((x) => x.type === "noise"); for (const x of N) { let n = 0; for (let k = x.s; k <= x.e; k++) { const p = x.r.index[k].get(x.id)!; if (sp(p) / 4 > maxS(p.weapon) * 0.55) n++; } if (n === 0) none++; if (n / (x.e - x.s + 1) < 0.5) half++; } console.log("noise: bez ani jednej klatki biegu", none, "mniej niż połowa klatek w biegu", half, "z", N.length);
  for (const [file, v] of [["/tmp/B.json", "B sytuacja"], ["/tmp/D.json", "D broń schowana + traf."]]) { const kept = [...V[v](all.filter((x) => x.type === "noise")), ...V[v](all.filter((x) => x.type === "jump"))]; writeFileSync(file, JSON.stringify(kept.map((x) => ({ type: x.type, matchId: x.m.id, pro: x.m.pro, r: x.r.number, id: x.id, tick: x.r.frames[x.s].tick, end: x.r.frames[x.e].tick, hit: x.hitBy, dur: x.dur })))); }
  await prisma.$disconnect();
})();
