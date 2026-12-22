/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
import { REFERENCE_NORMS } from "@/lib/norms/reference";
import { METRIC_DIRECTION, percentile, verdictVs } from "@/lib/norms/norms";
const db = new PrismaClient();
const q = (xs: number[], p: number) => percentile([...xs].sort((a, b) => a - b), p);
const r = (x: number) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
function auc(a: number[], b: number[]) { let s = 0; for (const x of a) for (const y of b) s += x > y ? 1 : x === y ? 0.5 : 0; return s / (a.length * b.length); }
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm order by src, id`);
  const ns = await db.normSample.findMany({ where: { side: "all" } });
  const src = new Map(mm.map((m) => [m.id, m.src]));
  const v = (s: any, k: string) => s.metrics[`${k}@all`]?.[0] as number | undefined;
  const get = (k: string, f: (m: string) => boolean) => ns.filter((s) => f(s.matchId)).map((s) => v(s, k)).filter((x): x is number => x != null);
  const isPro = (m: string) => src.get(m) === "pro";
  console.log("metric dir | REF 25/50/75 | PRO n 25/50/75 (delta%) | PUB n 50 | PUBbezValve n 50 | AUC pro lepsi (vs pub, vs pub bez valve) | mediany meczow pro | pub esea,faceit,valve | %pro 'worse' vs REF");
  for (const [k, dir] of Object.entries(METRIC_DIRECTION)) {
    const ref = REFERENCE_NORMS[k]; const p = get(k, isPro), u = get(k, (m) => !isPro(m)), u2 = get(k, (m) => !isPro(m) && src.get(m) !== "valve");
    const good = (a: number) => (dir === "higher" ? a : 1 - a);
    const per = mm.map((m) => [m.src, r(q(get(k, (x) => x === m.id), 0.5)), get(k, (x) => x === m.id).length]);
    const w = p.filter((x) => verdictVs(x, ref, dir) === "worse").length, b = p.filter((x) => verdictVs(x, ref, dir) === "better").length;
    const wu = u.filter((x) => verdictVs(x, ref, dir) === "worse").length;
    console.log(`${k.padEnd(15)} ${dir[0]} | ${ref.p25}/${ref.p50}/${ref.p75} | n${p.length} ${r(q(p, .25))}/${r(q(p, .5))}/${r(q(p, .75))} (${Math.round((q(p, .5) / ref.p50 - 1) * 100)}%) | n${u.length} ${r(q(u, .5))} | n${u2.length} ${r(q(u2, .5))} | ${r(good(auc(p, u)))} ${r(good(auc(p, u2)))} | ${per.filter((x) => x[0] === "pro").map((x) => x[1]).join(", ")} | ${per.filter((x) => x[0] !== "pro").map((x) => `${x[1]}(${x[2]})`).join(", ")} | worse pro ${w}/${p.length} pub ${wu}/${u.length} better pro ${b}`);
  }
  await db.$disconnect();
}
main();
