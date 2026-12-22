/* eslint-disable */
// @ts-nocheck
// Fizyka skoku: ile „skoków” detektora to prawdziwe skoki (wznoszenie >= 40 u), a ile schody/rampa/zeskok.
import { loadMatches, detect, prisma, T, sp, type Ep } from "./dzwiek-lib";
export function fiz(e: Ep) {
  // Z pozycji, nie z velZ: prawdziwy skok = wzniesienie >= 36 u w 3 klatkach (0,19 s); schody i drabina dają <= 33.
  const { r, id, s } = e, z = (k: number) => r.index[k]?.get(id)?.z; let rise = 0;
  for (let k = s - 2; k <= s + 1; k++) { const a = z(k), b = z(k + 3); if (a != null && b != null) rise = Math.max(rise, b - a); }
  const z0 = z(s - 2) ?? z(s)!; let land = 0; for (let k = s; k <= s + 16; k++) if (z(k) != null) land = z(k)! - z0;
  const nade = r.shots.some((x) => x.steamId === id && /grenade|flash|molotov|decoy/.test(x.weapon) && x.tick >= r.frames[s].tick - 0.1 * T && x.tick <= r.frames[s].tick + 0.6 * T);
  return { rise: Math.round(rise), po1s: Math.round(land), jump: rise >= 36, nade };
}
if (process.argv[1].endsWith("dzwiek-skok.ts")) (async () => {
  const c: any = {};
  for (const m of await loadMatches()) for (const e of detect(m)) if (e.type === "jump") { const f = fiz(e); const k = m.pro ? "pro" : "pub"; c[k] ??= { n: 0, skok: 0, rzut: 0, naMurek: 0, vzMed: [] }; c[k].n++; if (f.jump) { c[k].skok++; if (f.nade) c[k].rzut++; if (f.po1s >= 20) c[k].naMurek++; } c[k].vzMed.push(f.rise); }
  for (const k in c) { const v = c[k].vzMed.sort((a: number, b: number) => a - b); console.log(k, { ...c[k], vzMed: undefined }, "wzniesienie w 0,19 s, decyle", [0, .1, .25, .5, .75, .9, 1].map((q) => v[Math.floor(q * (v.length - 1))]).join(" ")); }
  // histogram
  await prisma.$disconnect();
})();
