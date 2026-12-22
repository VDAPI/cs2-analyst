/* eslint-disable */
// @ts-nocheck
/** Symulacja wariantów A/B/C na 594 ustaleniach + przeżywalność ocenionej próbki. Drugi argument "nowe" = lista ocalałych spoza próbki. */
import { load, prisma, sample, pl, at, dist, d2, blindLeft, freezeEnd, TYPES, getMapPlaces, type M, type R } from "./taktyka-lib";
import { V, N } from "./taktyka-oceny";
import { POW, HOLD } from "./taktyka-powody";
import { writeFileSync } from "node:fs";
import { zoneOf } from "/home/user/cs2-analyst/src/lib/analysis/sites";
const NADE = /grenade|molotov|inferno|flash|smoke|decoy|hegrenade|incgrenade/i;
(async () => {
  const t0 = Date.now(); const ms = await load(); const by = new Map(ms.map((m) => [m.id, m]));
  const sites = new Map<string, any>(); for (const m of ms) if (!sites.has(m.map)) sites.set(m.map, (await getMapPlaces(prisma, m.map)).sites);
  const F = await prisma.finding.findMany({ where: { type: { in: TYPES } }, orderBy: [{ matchId: "asc" }, { roundNumber: "asc" }, { tick: "asc" }, { steamId: "asc" }] });
  const verdict = new Map<string, string>();
  for (const t of TYPES) { let i = 0; ["pro", "pub"].forEach((s, si) => { const xs = F.filter((f) => f.type === t && (by.get(f.matchId)!.src === "pro") === (s === "pro")); for (const f of sample(xs, Math.min(N[t]?.[si] ?? 999, xs.length), 20261222)) verdict.set(f.id, V[t][i++]); }); if (i !== V[t].length) throw new Error(t + " " + i); }
  const S = 64;
  /** Zwraca powód odrzucenia albo null (zostaje). */
  function why(f: any, v: "A" | "B" | "C"): string | null {
    const m = by.get(f.matchId)!, r = m.rounds.get(f.roundNumber)!, T = f.tick, id = f.steamId; const me = pl(r, id, T - 4);
    if (v !== "C" && !me?.isAlive) return "gracz nie żyje (trener)";
    if (v === "C") { const x = (f.values as any)[0].value; const y = (f.values as any)[1]?.value;
      if (f.type === "missed_trade") return x <= 400 && y <= 900 ? null : "próg"; if (f.type === "untraded_death") return x >= 1200 ? null : "próg"; if (f.type === "early_rotation") return x <= 15 ? null : "próg"; if (f.type === "predictable_position") return x >= 85 ? null : "próg"; return null; }
    const side = me!.team; const now = at(r, T)!; const mates = now.players.filter((p) => p.isAlive && p.team === side && p.steamId !== id);
    const k = r.kills.find((k: any) => k.tick === T && (f.type === "missed_trade" ? k.attackerSteamId === f.targetSteamId : k.victimSteamId === id));
    const plant = r.bombs.find((b: any) => b.type === "PLANTED"); const since = plant ? (T - plant.tick) / S : -1; const left = plant ? 40 - since : -1;
    const mateDied = (sec: number, rad: number) => r.kills.some((q: any) => { if (q.victimSteamId === id || q.tick > T || q.tick < T - sec * S) return false; const p = pl(r, q.victimSteamId, q.tick - 4); return p?.team === side && dist({ x: q.victimPosX, y: q.victimPosY, z: q.victimPosZ }, me!) <= rad; });
    const moved = (sec: number) => { const a = pl(r, id, T - sec * S); return a ? d2(a, me!) : 0; };
    const soloSince = () => { const ds = r.kills.filter((q: any) => q.victimSteamId !== id && q.tick <= T && pl(r, q.victimSteamId, q.tick - 4)?.team === side).map((q: any) => q.tick); return Math.max(...ds); };
    if (f.type === "missed_trade") {
      const kp = { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ };
      if (me!.health < 20) return "hp < 20"; if (blindLeft(r, id, T) >= 0.5) return "oślepiony";
      if (k.throughSmoke || NADE.test(k.weapon)) return "zabójstwo przez dym/granatem";
      if (r.damages.some((d: any) => d.victimSteamId === id && d.attackerSteamId && d.tick >= T - S && d.tick <= T + 3 * S)) return "sam był trafiany";
      if (r.shots.some((s: any) => s.steamId === id && !NADE.test(s.weapon) && !/knife|bayonet/i.test(s.weapon) && s.tick >= T - S / 2 && s.tick <= T + 3 * S)) return "strzelał w tym oknie";
      if (r.reloads.some((s: any) => s.steamId === id && s.tick >= T - 2 * S && s.tick <= T + S / 2)) return "przeładowywał";
      if (r.kills.some((q: any) => q.victimSteamId === f.targetSteamId && q.tick > T && q.tick <= T + 5 * S && pl(r, q.attackerSteamId, q.tick)?.team === side)) return "trade w 3–5 s";
      if (v === "B") { const p = m.nav.path(me!, kp); if (p == null || p > 1000) return "droga do zabójcy > 1000 u"; }
      return null; }
    if (f.type === "untraded_death") {
      if (!mates.length) return "ostatni żywy (trener)"; const vp = me!, kp = { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ };
      if (mateDied(4, 1000)) return "kolega zginął obok ≤ 4 s wcześniej";
      const D = (a: any, b: any) => (v === "B" ? m.nav.path(a, b) ?? 9e3 : dist(a, b));
      if (Math.min(...mates.map((q) => Math.min(D(q, vp), D(q, kp)))) < 1000) return "kolega < 1000 u od ofiary lub zabójcy";
      if (v === "B" && side === "CT" && since < 0) { const sp = pl(r, id, freezeEnd(r) + 20 * S); const z = zoneOf(vp, m.place(vp), sites.get(m.map)); if (sp && dist(sp, vp) <= 600 && (z === "A" || z === "B")) return "bierna obrona swojego BS"; }
      return null; }
    if (f.type === "lurk_death") return mates.length >= 2 ? null : "zostało ≤ 2 graczy";
    if (f.type === "postplant_death") return since < 5 ? "< 5 s po plancie" : moved(4) >= 400 ? null : "stał na pozycji";
    if (f.type === "retake_solo") return !mates.length ? "ostatni żywy (trener)" : since < 5 ? "< 5 s po plancie" : left < 10 ? "< 10 s do wybuchu" : mateDied(4, 1000) ? "kolega zginął obok" : null;
    if (f.type === "clutch_decision") { const x = (f.values as any)[0]; if (/Czas w clutchu/.test(x.label)) return "przeżył = save"; const s0 = soloSince();
      if (side === "CT") return 40 - (s0 - plant.tick) / S < 10 && T - s0 >= 3 * S ? null : "clutch zaczął się, gdy był czas";
      if (since < 5) return "< 5 s po plancie"; if (T - s0 < 4 * S) return "sam < 4 s"; if (r.endTick - T < 5 * S) return "CT już rozbrajał"; return moved(3) >= 200 ? null : "czekał w kryjówce"; }
    if (f.type === "early_rotation") { const x = (f.values as any)[0].value; return x > 20 ? "> 20 s przed plantem" : null; }
    if (f.type === "isolated_aggression") { const s0 = sites.get(m.map); const z = zoneOf(me!, m.place(me!), s0); const onSite = now.players.some((q) => q.isAlive && q.team === side && q.steamId !== id && ["A", "B"].includes(zoneOf(q, m.place(q), s0) ?? "") && f.detail.includes(`sam na ${zoneOf(q, m.place(q), s0)}`)); const sp = pl(r, id, freezeEnd(r) + 20 * S)!; const other = f.detail.includes("sam na A") ? s0.B : s0.A; if (/Bombsite/.test(m.place(me!))) return "zginął na swoim BS"; if (onSite) return "na BS był już kolega"; if (other && d2(sp, other) - d2(me!, other) > 800) return "rotował"; return null; }
    if (f.type === "predictable_position") { const n = F.filter((g) => g.type === f.type && g.matchId === f.matchId && g.steamId === f.steamId && g.costly).length; return n >= 2 ? null : "jedna śmierć na pozycji"; }
    return null;
  }
  const PR = { pro: 660, pub: 639 }; const tot: any = {}; const out: any[] = []; const reasons: any = {}; const surv: any[] = [];
  for (const t of [...TYPES]) { const xs = F.filter((f) => f.type === t); const row: any = { typ: t };
    for (const v of ["0", "A", "B", "C"] as const) { const keep = xs.filter((f) => { if (v === "0") return true; const w = why(f, v); if (w && v !== "C") { reasons[v] ??= {}; reasons[v][`${t}: ${w}`] = (reasons[v][`${t}: ${w}`] ?? 0) + 1; } if (!w && v === "B" && !verdict.has(f.id)) surv.push(f); return !w; });
      for (const s of ["pro", "pub"] as const) { const n = keep.filter((f) => (by.get(f.matchId)!.src === "pro") === (s === "pro")).length; row[`${v}_${s}`] = +(n / PR[s] * 24).toFixed(2); tot[`${v}_${s}`] = (tot[`${v}_${s}`] ?? 0) + n; }
      for (const c of "PWF") { const all = xs.filter((f) => verdict.get(f.id) === c).length, kk = keep.filter((f) => verdict.get(f.id) === c).length; row[`${v}_${c}`] = `${kk}/${all}`; tot[`${v}_${c}`] = (tot[`${v}_${c}`] ?? 0) + kk; } }
    out.push(row); }
  for (const v of ["0", "A", "B", "C"]) { console.log(`\n== ${v}`); console.table(out.map((r) => ({ typ: r.typ, pro: r[`${v}_pro`], pub: r[`${v}_pub`], P: r[`${v}_P`], W: r[`${v}_W`], F: r[`${v}_F`] }))); console.log("RAZEM pro", (tot[`${v}_pro`] / PR.pro * 24).toFixed(2), "pub", (tot[`${v}_pub`] / PR.pub * 24).toFixed(2), "P", tot[`${v}_P`], "W", tot[`${v}_W`], "F", tot[`${v}_F`], "n", tot[`${v}_pro`], tot[`${v}_pub`]); }
  console.log("powody", JSON.stringify(reasons, null, 1));
  if (process.argv[2]) console.log("NOWE", JSON.stringify(["missed_trade", "untraded_death"].map((t) => [t, ["pro", "pub"].map((s) => sample(surv.filter((f) => f.type === t && (by.get(f.matchId)!.src === "pro") === (s === "pro")), 8, 7).map((f) => f.id))])));
  { // próbka do .md + kontrola dubli po wariancie B
    const W: any = { P: "prawdziwy", W: "wątpliwy", F: "fałszywy" }; let md = "";
    for (const t of TYPES) { if (POW[t].length !== V[t].length) throw new Error("powody " + t + " " + POW[t].length + "/" + V[t].length); let i = 0; md += `\n### ${t}\n\n| findingId | źródło | werdykt | powód | wariant B |\n|---|---|---|---|---|\n`;
      ["pro", "pub"].forEach((s, si) => { const xs = F.filter((f) => f.type === t && (by.get(f.matchId)!.src === "pro") === (s === "pro")); for (const f of sample(xs, Math.min(N[t]?.[si] ?? 999, xs.length), 20261222)) { md += `| ${f.id} | ${by.get(f.matchId)!.src} | ${W[V[t][i]]} | ${POW[t][i]} | ${why(f, "B") ?? "zostaje"} |\n`; i++; } }); }
    md += "\n### Druga próbka: 32 ustalenia, które zostają w wariancie B i nie były wcześniej oceniane\n\n| findingId | typ | werdykt | powód |\n|---|---|---|---|\n"; const hc: any = {};
    for (const [id, v, p] of HOLD) { const f = F.find((x) => x.id === id)!; if (why(f, "B")) throw new Error("nie zostaje " + id); const key = `${f.type} ${by.get(f.matchId)!.src === "pro" ? "pro" : "pub"} ${v}`; hc[key] = (hc[key] ?? 0) + 1; md += `| ${id} | ${f.type} | ${W[v]} | ${p} |\n`; }
    writeFileSync("/tmp/taktyka-probka.md", md); console.log("druga próbka", hc);
    const D = new Map<string, string[]>(); for (const f of F) if (["untraded_death", "missed_trade"].includes(f.type)) { const k = `${f.matchId}|${f.tick}|${f.targetSteamId}`; D.set(k, [...(D.get(k) ?? []), f.type + (why(f, "B") ? "-" : "+")]); }
    console.log("śmierci z parą untraded+missed: teraz", [...D.values()].filter((x) => x.length > 1).length, "w B", [...D.values()].filter((x) => x.length > 1 && x.every((y) => y.endsWith("+"))).length);
    const pairs = F.filter((f) => f.type === "untraded_death" && (f.values as any)[0].value <= 900).length; console.log("untraded 700–900 u", pairs);
    const kept = F.filter((f) => !why(f, "B")); const again = (f: any) => { const r = by.get(f.matchId)!.rounds.get(f.roundNumber)!; const s = pl(r, f.steamId, f.tick - 4)?.team; return r.kills.some((k: any) => k.attackerSteamId === f.targetSteamId && k.tick > f.tick && k.tick <= f.tick + 8 * 64 && pl(r, k.victimSteamId, k.tick - 4)?.team === s); };
    const mk = kept.filter((f) => f.type === "missed_trade"); console.log("missed_trade w B", mk.length, "high wg obecnej reguły", mk.filter((f) => f.severity === "high").length, "high wg nowej (kolejny zabity ≤ 8 s)", mk.filter(again).length);
    console.log("high wszystkie typy teraz", F.filter((f) => f.severity === "high").length, "/", F.length, "w B", kept.filter((f) => (f.type === "missed_trade" ? again(f) : f.severity === "high")).length, "/", kept.length);
    const J: any = { P: 0, W: 0, F: 0 }, J2: any = { P: 0, W: 0, F: 0 }; for (const f of mk) { const v = verdict.get(f.id) ?? HOLD.find((h) => h[0] === f.id)?.[1]; if (v) { J[v]++; if (again(f)) J2[v]++; } } console.log("ocenione missed_trade w B", J, "z nową high", J2);
  }
  console.log("ms", Date.now() - t0); await prisma.$disconnect();
})();
