/* eslint-disable */
// @ts-nocheck
// Normy na probkach dzisiejszych (fix=false) i po korekcie predkosci /4 (fix=true). Bez meczu valve (13-0, gracze AFK).
import { readFileSync, writeFileSync } from "node:fs";
import { REFERENCE_NORMS } from "@/lib/norms/reference";
import { METRIC_DIRECTION, summarize, verdictVs } from "@/lib/norms/norms";
let seed = 42; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const auc = (a: number[], b: number[]) => { let s = 0; for (const x of a) for (const y of b) s += x > y ? 1 : x === y ? 0.5 : 0; return s / (a.length * b.length); };
const all = JSON.parse(readFileSync("/home/user/audit/skrypty/role-v4-probki.json", "utf8")).filter((s: any) => s.src !== "valve");
const keys = Object.keys(METRIC_DIRECTION);
const val = (s: any, k: string) => s.metrics[`${k}@all`]?.[0] as number | undefined;
const vals = (l: any[], k: string) => l.map((s) => val(s, k)).filter((x): x is number => x != null);
const save: any = {};
for (const fix of [false, true]) {
  const l = all.filter((s: any) => s.fix === fix), pro = l.filter((s: any) => s.src === "pro"), pub = l.filter((s: any) => s.src !== "pro");
  const proM = [...new Set(pro.map((s: any) => s.matchId))] as string[], pubM = [...new Set(pub.map((s: any) => s.matchId))] as string[];
  const dA = (k: string, P: any[], U = pub) => { const a = vals(P, k), b = vals(U, k); if (a.length < 5 || b.length < 5) return null; const x = auc(a, b); return METRIC_DIRECTION[k] === "higher" ? x : 1 - x; };
  const tab = keys.map((k) => { const a = vals(pro, k), b = vals(pub, k), x = dA(k, pro), r = REFERENCE_NORMS[k]; let p: number | null = null;
    if (x != null) { const pool = [...a, ...b]; let hit = 0; const N = 4000; for (let i = 0; i < N; i++) { for (let j = pool.length - 1; j > 0; j--) { const t = Math.floor(rnd() * (j + 1)); [pool[j], pool[t]] = [pool[t], pool[j]]; } if (Math.abs(auc(pool.slice(0, a.length), pool.slice(a.length)) - 0.5) >= Math.abs(x - 0.5) - 1e-9) hit++; } p = Math.round((1000 * hit) / N) / 1000; }
    const st = a.length ? summarize(a) : null; const med = (m: string) => { const v = vals(l.filter((s: any) => s.matchId === m), k); return v.length ? summarize(v).p50 : null; };
    return { metryka: k, wzor: r.p50, n_pro: a.length, pro25: st?.p25 ?? null, pro50: st?.p50 ?? null, pro75: st?.p75 ?? null, odchylenie_proc: st && r.p50 ? Math.round((st.p50 / r.p50 - 1) * 100) : null, w_zakresie: st ? st.p50 >= r.p25 && st.p50 <= r.p75 : null, n_pub: b.length, pub50: b.length ? summarize(b).p50 : null, auc: x == null ? null : Math.round(x * 100) / 100, p, proMecze: proM.map(med).join("/"), pubMecze: pubM.map(med).join("/") }; });
  console.log(fix ? "\n=== PO KOREKCIE /4" : "\n=== DZIS"); console.table(tab); save[fix ? "po" : "dzis"] = tab;
  const rate = (norm: (k: string, m: string) => any, use: (k: string, m: string) => boolean) => { const f = (q: any[]) => { let w = 0, b = 0, n = 0; for (const s of q) for (const k of keys) { const v = val(s, k); if (v == null || !use(k, s.matchId)) continue; const nn = norm(k, s.matchId); if (!nn) continue; n++; const d = verdictVs(v, nn, METRIC_DIRECTION[k]); if (d === "worse") w++; if (d === "better") b++; } return `gorzej ${(w / q.length).toFixed(1)} lepiej ${(b / q.length).toFixed(1)} z ${(n / q.length).toFixed(1)} (${Math.round((100 * w) / n)}%)`; }; return `pub: ${f(pub)} | pro: ${f(pro)}`; };
  const loo = (k: string, m: string) => { const v = vals(pro.filter((s: any) => s.matchId !== m), k); return v.length >= 8 ? summarize(v) : null; };
  const looSet = (P: any[], U: any[]) => new Set(keys.filter((k) => (dA(k, P, U) ?? 0) >= 0.55));
  const sel = looSet(pro, pub);
  console.log("wzorce z reference.ts:", rate((k) => REFERENCE_NORMS[k], () => true));
  console.log("zmierzone (pro bez wlasnego meczu):", rate(loo, () => true));
  console.log("zmierzone, metryki AUC>=0.55:", [...sel].join(","), "|", rate(loo, (k) => sel.has(k)));
  const byM = new Map([...proM.map((m) => [m, looSet(pro.filter((s: any) => s.matchId !== m), pub)] as const), ...pubM.map((m) => [m, looSet(pro, pub.filter((s: any) => s.matchId !== m))] as const)]);
  console.log("to samo, wybor metryk bez ocenianego meczu:", rate(loo, (k, m) => byM.get(m)!.has(k)));
  console.log("w kazdym wyborze:", [...sel].filter((k) => [...byM.values()].every((s) => s.has(k))).join(","));
  console.log("odwrotnie (<=0.45):", tab.filter((t) => t.auc != null && t.auc <= 0.45).map((t) => t.metryka).join(","), "| bez roznicy:", tab.filter((t) => t.auc != null && t.auc > 0.45 && t.auc < 0.55).map((t) => t.metryka).join(","));
  console.log("mediana pro poza srodkiem wzorca:", tab.filter((t) => t.w_zakresie === false).length, "/", tab.filter((t) => t.w_zakresie != null).length);
}
const need = (a: number) => Math.ceil((1.96 + 0.84) ** 2 / (12 * 0.25 * (a - 0.5) ** 2) / 2); console.log("n na grupe do wykrycia AUC 0.63 / 0.60 (moc 80%):", need(0.63), need(0.6));
writeFileSync("/home/user/audit/skrypty/role-normy-wyniki.json", JSON.stringify(save, null, 1));
