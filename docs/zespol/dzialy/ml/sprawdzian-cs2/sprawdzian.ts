/**
 * How the win-probability models do on the CS2 matches in the database: the
 * app's own check, bias with a 90% interval (matches resampled), every map,
 * and whether the jump at a kill has the right size (slope 1 = right).
 *
 * Run: npx tsx --tsconfig tsconfig.json docs/zespol/dzialy/ml/sprawdzian-cs2/sprawdzian.ts
 */
import { PrismaClient } from "@prisma/client";
import { checkPool, slicesOf } from "@/lib/winprob/reliability";
import { snapshotPoints, calibrationReport, type StoredSnapshots } from "@/lib/winprob/calibration";
import { PRIOR_MODEL, CHECK_MODEL } from "@/lib/winprob/prior";
const prisma = new PrismaClient();
interface P { m: number; r: string; p: number; y: number; w: number; s: string[]; alive: number; prev?: number }
let seed = 1; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const wmean = (a: P[], f: (x: P) => number) => { let s = 0, w = 0; for (const x of a) { s += x.w * f(x); w += x.w; } return s / w; };
const q = (v: number[], x: number) => [...v].sort((a, b) => a - b)[Math.floor(x * (v.length - 1))];
const pc = (v: number) => (100 * v).toFixed(1);
async function main() {
  const rows = await prisma.winProbData.findMany({ where: { clean: true, rounds: { gt: 0 } }, select: { features: true, rows: true, map: true, rounds: true } });
  const sets = rows.map((r) => ({ features: r.features as string[], rows: r.rows as StoredSnapshots["rows"] }));
  console.log("matches", rows.length, "rounds", rows.reduce((a, r) => a + r.rounds, 0));
  for (const [name, model] of [["trees", PRIOR_MODEL], ["logistic", CHECK_MODEL]] as const) {
    console.log("==", name, JSON.stringify(checkPool(sets, model)));
    const pts: P[] = [];
    sets.forEach((set, m) => {
      const sc = snapshotPoints([set], model);
      const it = set.features.indexOf("t_alive") + 3, ic = set.features.indexOf("ct_alive") + 3;
      set.rows.forEach((row, i) => {
        const f = Object.fromEntries(set.features.map((n, j) => [n, row[j + 3] ?? NaN]));
        const { p, y, w } = sc.points[i];
        const alive = Number(row[it]) * 10 + Number(row[ic]);
        const pr = i && set.rows[i - 1][0] === row[0] ? pts[pts.length - 1] : undefined;
        pts.push({ m, r: `${m}:${row[0]}`, p, y, w, alive, s: ["all", rows[m].map, ...slicesOf(f)], prev: pr && pr.alive !== alive ? pr.p : undefined });
      });
    });
    const byM = Array.from({ length: sets.length }, (_, m) => pts.filter((x) => x.m === m));
    const boots = Array.from({ length: 200 }, () => byM.flatMap(() => byM[Math.floor(rnd() * byM.length)]));
    for (const s of ["all", "1v1", "5v5", "eco", "post_plant", ...new Set(rows.map((r) => r.map))]) {
      const sel = pts.filter((x) => x.s.includes(s));
      const bias = (a: P[]) => wmean(a.filter((x) => x.s.includes(s)), (x) => x.p - x.y);
      const b = boots.map(bias);
      const ll = wmean(sel, (x) => -Math.log(Math.max(1e-6, x.y ? x.p : 1 - x.p)));
      console.log(s.padEnd(12), "rounds", new Set(sel.map((x) => x.r)).size, "ll", ll.toFixed(4), "ece", pc(calibrationReport(sel as never, 1).ece), "T bias", pc(bias(sel)), `[${pc(q(b, 0.05))}, ${pc(q(b, 0.95))}]`);
    }
    // Size of the jump at a kill: regress (result - before) on the jump; 1 = right size.
    const slope = (a: P[]) => { let n = 0, d = 0; for (const x of a) if (x.prev != null) { const j = x.p - x.prev; n += j * (x.y - x.prev); d += j * j; } return n / d; };
    const b = boots.map(slope);
    console.log("kill jump slope", slope(pts).toFixed(2), `[${q(b, 0.05).toFixed(2)}, ${q(b, 0.95).toFixed(2)}]`, "kills", pts.filter((x) => x.prev != null).length);
    console.log("bins", calibrationReport(pts as never, 1).bins.map((x) => JSON.stringify(x)).join(" ").slice(0, 900));
  }
  await prisma.$disconnect();
}
main();
