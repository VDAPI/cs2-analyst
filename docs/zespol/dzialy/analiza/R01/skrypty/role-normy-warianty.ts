/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
import { REFERENCE_NORMS } from "@/lib/norms/reference";
import { METRIC_DIRECTION, summarize, verdictVs, percentile } from "@/lib/norms/norms";
import { playerMetrics } from "@/lib/findings/report";
import { writeFileSync } from "node:fs";
const db = new PrismaClient();
let seed = 42; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const auc = (a: number[], b: number[]) => { let s = 0; for (const x of a) for (const y of b) s += x > y ? 1 : x === y ? 0.5 : 0; return s / (a.length * b.length); };
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm`);
  const src = new Map(mm.map((m) => [m.id, m.src as string]));
  const all = (await db.normSample.findMany({ where: { side: "all" } })).filter((s) => src.get(s.matchId) !== "valve");
  const pro = all.filter((s) => src.get(s.matchId) === "pro"), pub = all.filter((s) => src.get(s.matchId) !== "pro");
  const val = (s: any, k: string) => s.metrics[`${k}@all`]?.[0] as number | undefined;
  const vals = (l: any[], k: string) => l.map((s) => val(s, k)).filter((x): x is number => x != null);
  const proM = [...new Set(pro.map((s) => s.matchId))];
  const keys = Object.keys(METRIC_DIRECTION);
  const dirAuc = (k: string, P: any[], U: any[]) => { const a = vals(P, k), b = vals(U, k); if (a.length < 5 || b.length < 5) return null; const x = auc(a, b); return METRIC_DIRECTION[k] === "higher" ? x : 1 - x; };
  const out: any[] = [];
  for (const k of keys) {
    const a = vals(pro, k), b = vals(pub, k); const x = dirAuc(k, pro, pub); const st = a.length ? summarize(a) : null; const ref = REFERENCE_NORMS[k];
    let p = null as number | null;
    if (x != null) { const pool = [...a, ...b]; let hit = 0; const N = 4000; for (let i = 0; i < N; i++) { for (let j = pool.length - 1; j > 0; j--) { const t = Math.floor(rnd() * (j + 1)); [pool[j], pool[t]] = [pool[t], pool[j]]; } const y = auc(pool.slice(0, a.length), pool.slice(a.length)); if (Math.abs(y - 0.5) >= Math.abs(x - 0.5) - 1e-9) hit++; } p = hit / N; }
    const iqrHit = st ? a.filter((v) => v >= ref.p25 && v <= ref.p75).length : 0;
    const mp = proM.map((m) => percentile(vals(pro.filter((s) => s.matchId === m), k).sort((c, d) => c - d), 0.5));
    out.push({ k, dir: METRIC_DIRECTION[k], ref: ref.p50, n: a.length, p25: st?.p25, p50: st?.p50, p75: st?.p75, pubN: b.length, pub50: b.length ? summarize(b).p50 : null, auc: x == null ? null : Math.round(x * 100) / 100, p, wZakresie: iqrHit, medianyPro: mp.map((v) => Math.round(v * 10) / 10) });
  }
  console.table(out.map((o) => ({ ...o, medianyPro: o.medianyPro.join("/") })));
  // Warianty: ile metryk na gracza na mecz dostaje "gorzej niz pro"
  const rate = (norm: (k: string, m: string) => any, use: (k: string, m: string) => boolean) => {
    const f = (l: any[]) => { let w = 0, b = 0, n = 0; for (const s of l) for (const k of keys) { const v = val(s, k); if (v == null || !use(k, s.matchId)) continue; const nn = norm(k, s.matchId); if (!nn) continue; n++; const vd = verdictVs(v, nn, METRIC_DIRECTION[k]); if (vd === "worse") w++; if (vd === "better") b++; } return { gorzej: +(w / l.length).toFixed(1), lepiej: +(b / l.length).toFixed(1), metryk: +(n / l.length).toFixed(1), odsetek: +(100 * w / n).toFixed(0) }; };
    return { pub: f(pub), pro: f(pro) };
  };
  const loo = (k: string, m: string) => { const v = vals(pro.filter((s) => s.matchId !== m), k); return v.length >= 8 ? summarize(v) : null; };
  const pass = (k: string, P = pro) => { const x = dirAuc(k, P, pub); return x != null && x >= 0.55; };
  const sel = keys.filter((k) => pass(k));
  console.log("dzis (reference):", JSON.stringify(rate((k) => REFERENCE_NORMS[k], () => true)));
  console.log("A (zmierzone, pro bez wlasnego meczu):", JSON.stringify(rate(loo, () => true)));
  console.log("B (A + tylko metryki AUC>=0.55):", sel.join(","), JSON.stringify(rate(loo, (k) => sel.includes(k))));
  console.log("B, wybor metryk bez wlasnego meczu:", JSON.stringify(rate(loo, (k, m) => pass(k, pro.filter((s) => s.matchId !== m)))));
  for (const m of proM) console.log("  wybor bez", m, keys.filter((k) => pass(k, pro.filter((s) => s.matchId !== m))).join(","));
  const rev = keys.filter((k) => { const x = dirAuc(k, pro, pub); return x != null && x <= 0.45; }); console.log("odwrotny kierunek AUC<=0.45:", rev.join(","));
  console.log("bez roznicy 0.45-0.55:", keys.filter((k) => { const x = dirAuc(k, pro, pub); return x != null && x > 0.45 && x < 0.55; }).join(","));
  // Norma z jednego meczu (MIN_NORM_N = 8)
  for (const m of proM) { const o = pro.filter((s) => s.matchId !== m), one = pro.filter((s) => s.matchId === m); let w = 0, out25 = 0, n = 0; for (const s of o) for (const k of keys) { const v = val(s, k), t = vals(one, k); if (v == null || t.length < 8) continue; const nn = summarize(t); n++; const vd = verdictVs(v, nn, METRIC_DIRECTION[k]); if (vd === "worse") w++; if (vd !== "within") out25++; } console.log("norma z jednego meczu", m, `inni pro gorzej ${(100 * w / n).toFixed(0)}% poza srodkiem ${(100 * out25 / n).toFixed(0)}% (oczekiwane 25/50)`); }
  // Progi raportu: jaki status dostaja pro
  const st: Record<string, any> = {};
  for (const [lab, l] of [["pro", pro], ["pub", pub]] as const) for (const s of l) {
    const w = { matchId: s.matchId, steamId: s.steamId };
    const [me, ai, ta, ut] = await Promise.all([db.mechanicsStats.findFirst({ where: w }), db.aimStats.findFirst({ where: w }), db.tacticsStats.findFirst({ where: w }), db.utilityStats.findFirst({ where: w })]);
    for (const x of playerMetrics(me as any, ai as any, ta as any, ut as any)) { const q = (st[x.key] ??= { pro: {}, pub: {} }); q[lab][x.status] = (q[lab][x.status] ?? 0) + 1; }
  }
  for (const [k, q] of Object.entries(st)) console.log("prog", k.padEnd(15), "pro", JSON.stringify(q.pro), "pub", JSON.stringify(q.pub));
  writeFileSync("/home/user/audit/skrypty/role-normy-wyniki.json", JSON.stringify(out, null, 1));
  await db.$disconnect();
}
main();
