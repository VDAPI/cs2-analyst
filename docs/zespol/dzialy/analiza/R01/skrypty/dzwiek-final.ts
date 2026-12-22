/* eslint-disable */
// @ts-nocheck
// Tabela końcowa wariantów (noise + jump), próbka i wariant C oceniony w całości.
import { loadMatches, detect, prisma, T } from "./dzwiek-lib";
import { analyse, VERDICT, type X } from "./dzwiek-sym";
const P = ["r19/121578", "r20/129331", "r12/80871", "r4/24680", "r24/153177"], W = ["r22/221105", "r15/153238", "r15/96870", "r11/74597", "r2/23137", "r29/187357", "r14/92311"];
const one = (l: X[]) => { const m = new Map<string, X>(); for (const x of l) { const k = [x.m.id, x.r.number, x.id].join(); const o = m.get(k); const sc = (y: X) => (y.hitBy ? 100 : 0) + (y.type === "noise" ? 1 : 0) + y.dur; if (!o || sc(x) > sc(o)) m.set(k, x); } return [...m.values()]; };
(async () => {
  const ms = await loadMatches(), old = ms.flatMap((m) => detect(m)), a4 = ms.flatMap((m) => detect(m, 4)), all = ms.flatMap(analyse);
  const smp: any[] = []; for (const [t, n] of [["noise", 15], ["jump", 12]] as const) smp.push(...await prisma.$queryRawUnsafe<any[]>(`select * from (select f.*, row_number() over (partition by (mm.src='pro') order by md5(f.id||'s1')) rn from "Finding" f join mm on mm.id=f."matchId" where type='${t}') x where rn<=${n}`));
  const quiet = (x: X) => x.knew && !x.seen && !x.fired && !x.cover && !x.retake, ok = (x: X) => (x.type === "noise" ? true : !x.climb && !x.nade);
  const N = (l: any[]) => l.map((x) => ({ type: x.type, m: x.m, r: x.r, id: x.id, a: x.from ?? x.r.frames[x.s].tick, b: x.r.frames[x.e].tick }));
  const variants: [string, any[]][] = [["dziś (bez limitu 40)", N(old)], ["A tylko prędkość", N(a4)], ["B sytuacja", N(one(all.filter((x) => quiet(x) && ok(x) && (x.type === "jump" || x.dur >= 0.5))))], ["C broń schowana + trafiony", N(one(all.filter((x) => quiet(x) && ok(x) && x.hands >= 0.25 && !!x.hitBy)))]];
  const f = (l: any[], pro: boolean, t?: string) => (l.filter((x) => x.m.pro === pro && (!t || x.type === t)).length / (pro ? 660 : 639) * 24).toFixed(2);
  for (const [n, l] of variants) {
    const alive = smp.filter((q) => { const e = old.find((x) => x.type === q.type && x.m.id === q.matchId && x.r.number === q.roundNumber && x.id === q.steamId && x.from === q.tick)!; return l.some((x) => x.m.id === q.matchId && x.r.number === q.roundNumber && x.id === q.steamId && (n.startsWith("C") || n.startsWith("B") || x.type === q.type) && x.a <= e.endTick + 0.5 * T && x.b >= e.from - 0.5 * T); });
    const c = (k: string) => `${alive.filter((q) => (VERDICT[q.id] ?? "f") === k).length}/${smp.filter((q) => (VERDICT[q.id] ?? "f") === k).length}`;
    console.log(n.padEnd(28), `razem pub ${f(l, false)} pro ${f(l, true)} | noise ${f(l, false, "noise")}/${f(l, true, "noise")} | jump ${f(l, false, "jump")}/${f(l, true, "jump")} | n=${l.length} | próbka p ${c("p")} w ${c("w")} f ${c("f")}`);
  }
  for (const x of one(all.filter((x) => quiet(x) && ok(x) && x.hands >= 0.25 && !!x.hitBy))) { const k = `r${x.r.number}/${x.r.frames[x.s].tick}`; console.log("C:", x.m.id.slice(0, 9), k, x.type, x.m.pro ? "pro" : "pub", m1(x), P.includes(k) ? "prawdziwy" : W.includes(k) ? "wątpliwy" : x.type === "jump" ? "?" : "fałszywy"); }
  await prisma.$disconnect();
})();
const m1 = (x: X) => `${x.m.names.get(x.id)} ${x.dur.toFixed(1)} s`;
