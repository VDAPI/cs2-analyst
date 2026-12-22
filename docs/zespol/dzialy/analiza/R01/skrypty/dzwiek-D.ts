/* eslint-disable */
// @ts-nocheck
// Ocena ręczna wszystkich 28 momentów wariantu D i zawężeń; oraz wpływ złej prędkości na resztę analizy aim/mechaniki.
import { loadMatches, prisma, dist, T } from "./dzwiek-lib";
import { analyse, V } from "./dzwiek-sym";
import { loadAimInput } from "../../cs2-analyst/src/lib/analysis/persist-aim";
import { analyzeAim } from "../../cs2-analyst/src/lib/analysis/aim";
const P = ["r19/121578", "r20/129331", "r12/80871", "r4/24680", "r24/153177"], W = ["r22/221105", "r15/153238", "r15/96870", "r11/74597", "r2/23137", "r29/187357", "r14/92311"];
(async () => {
  const ms = await loadMatches(), all = ms.flatMap(analyse).filter((x) => x.type === "noise");
  const key = (x: any) => `r${x.r.number}/${x.r.frames[x.s].tick}`, v = (x: any) => (P.includes(key(x)) ? "p" : W.includes(key(x)) ? "w" : "f");
  const D = V["D broń schowana + traf."](all);
  const alone = (x: any) => ![...x.r.index[x.s].values()].some((o: any) => o.steamId !== x.id && o.team === x.r.teamOf.get(x.id) && o.isAlive && dist(o, x.r.index[x.s].get(x.id)) <= 600);
  const show = (n: string, l: any[]) => { const c = (k: string, q = l) => q.filter((x) => v(x) === k).length; const pb = l.filter((x) => !x.m.pro).length, pr = l.length - pb; console.log(n.padEnd(34), `n=${l.length} p${c("p")} w${c("w")} f${c("f")} | pub ${(pb / 639 * 24).toFixed(2)} pro ${(pr / 660 * 24).toFixed(2)}`); };
  show("D", D); show("D + bez osłony", D.filter((x) => !x.cover)); show("D + sam (brak kolegi ≤600 u)", D.filter(alone)); show("D + sam + bez osłony", D.filter((x) => alone(x) && !x.cover)); show("D + trafiony ≤1,5 s po biegu", D.filter((x) => x.hitDelay <= 1.5));
  console.log("max na gracza na mecz (D):", Math.max(...Object.values(D.reduce((a: any, x) => ((a[x.m.id + x.id] = (a[x.m.id + x.id] ?? 0) + 1), a), {})) as any));
  // wpływ na inne typy z aim.ts
  for (const div of [1, 4]) { const c: any = {}; for (const m of ms) { const inp = (await loadAimInput(prisma, m.id))!; const input = div === 1 ? inp : { ...inp, rounds: inp.rounds.map((r) => ({ ...r, frames: r.frames.map((f) => ({ tick: f.tick, players: f.players.map((p) => ({ ...p, velX: p.velX / 4, velY: p.velY / 4, velZ: p.velZ / 4 })) })) })) }; for (const p of analyzeAim(input)) { const k = m.pro ? "pro" : "pub"; c[k] ??= { peeks: 0, dryPeeks: 0, dryPeeksLost: 0, jumps: 0, jumpsNearEnemy: 0, noiseEpisodes: 0, noiseCostly: 0 }; for (const q in c[k]) c[k][q] += (p as any)[q]; } } console.log("prędkość /", div, JSON.stringify(c)); }
  await prisma.$disconnect();
})();
