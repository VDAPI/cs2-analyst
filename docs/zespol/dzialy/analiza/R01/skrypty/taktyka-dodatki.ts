/* eslint-disable */
// @ts-nocheck
import { load, prisma, pl, at, dist, d2, freezeEnd, getMapPlaces, sample } from "./taktyka-lib";
import { zoneOf } from "/home/user/cs2-analyst/src/lib/analysis/sites";
(async () => { const ms = await load(); const by = new Map(ms.map((m) => [m.id, m])); const src = (f: any) => (by.get(f.matchId)!.src === "pro" ? "pro" : "pub");
  // 1. bierna gra na izolowanym BS karana jako untraded_death
  const U = await prisma.finding.findMany({ where: { type: "untraded_death" } }); const c: any = { pro: 0, pub: 0 }, own: any = { pro: 0, pub: 0 }, ids: string[] = []; const sev: any = {};
  for (const f of U) { const m = by.get(f.matchId)!, r = m.rounds.get(f.roundNumber)!; const S = (await getMapPlaces(prisma, m.map)).sites; const me = pl(r, f.steamId, f.tick - 4); if (me?.team !== "CT") continue; const p = r.bombs.find((b: any) => b.type === "PLANTED"); if (p && p.tick < f.tick) continue; const t = freezeEnd(r) + 20 * 64; if (t >= f.tick) continue; const sp = pl(r, f.steamId, t); if (!sp?.isAlive) continue; const z = zoneOf(sp, null, S); if (z !== "A" && z !== "B") continue; if (dist(sp, me) > 600) continue; own[src(f)]++; const near = Math.min(9e9, ...at(r, t)!.players.filter((q) => q.isAlive && q.team === "CT" && q.steamId !== f.steamId).map((q) => dist(q, sp))); if (near >= 1200) { c[src(f)]++; ids.push(f.id); sev[f.severity] = (sev[f.severity] ?? 0) + 1; } }
  console.log("untraded_death: CT zginął na swoim ustawieniu na BS przed plantem", own, "w tym izolowany (≥1200 u)", c, sev, ids.slice(0, 4));
  // 2. trener: rundy esea, gdzie realnie został 1 żywy, a kod widział 2
  const e = ms.find((m) => m.src === "esea")!; let miss = 0; for (const r of e.rounds.values()) { const f = at(r, r.endTick)!; const coach = f.players.find((p) => /^Coach/.test(m2(e, p.steamId))); const side = coach?.team; if (!side) continue; const ds = r.kills.filter((k: any) => k.tick <= r.endTick && pl(r, k.victimSteamId, k.tick - 4)?.team === side).map((k: any) => k.tick); if (new Set(ds).size >= 4) { const t = ds.sort((a: number, b: number) => a - b)[3]; const en = at(r, t)!.players.filter((p) => p.isAlive && p.team !== side).length; if (en > 0) miss++; } }
  console.log("clutche 1vX drużyny z trenerem niewidoczne dla detektora (rundy)", miss, "z", e.rounds.size);
  const cl = await prisma.finding.count({ where: { matchId: e.id, type: "clutch_decision" } }); console.log("clutch_decision esea", cl);
  // 3. severity high teraz i po regule "zabójca zabił kolejnego w ≤ 8 s"
  const Mt = await prisma.finding.findMany({ where: { type: "missed_trade" } }); let h = 0, h2 = 0, costly8 = 0; for (const f of Mt) { const r = by.get(f.matchId)!.rounds.get(f.roundNumber)!; const s = pl(r, f.steamId, f.tick)?.team; if (f.severity === "high") h++; const again = r.kills.some((k: any) => k.attackerSteamId === f.targetSteamId && k.tick > f.tick && k.tick <= f.tick + 8 * 64 && pl(r, k.victimSteamId, k.tick - 4)?.team === s); if (again) h2++; }
  console.log("missed_trade n", Mt.length, "high teraz", h, "zabójca zabił kolejnego ≤ 8 s", h2);
  const costly = Mt.filter((f) => f.costly).length; console.log("costly teraz (kiedykolwiek w rundzie)", costly);
  // 4. missed_trade: odległość w linii vs droga
  let far = { pro: 0, pub: 0 }; for (const f of Mt) { const m = by.get(f.matchId)!, r = m.rounds.get(f.roundNumber)!; const k = r.kills.find((k: any) => k.tick === f.tick && k.attackerSteamId === f.targetSteamId); const p = m.nav.path(pl(r, f.steamId, f.tick)!, { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ }); if (p == null || p > 1000) far[src(f) as "pro"]++; } console.log("missed_trade: droga do zabójcy > 1000 u", far);
  let lvl = 0, nn = 0; for (const f of Mt) { const m = by.get(f.matchId)!; if (m.map !== "de_nuke") continue; nn++; const r = m.rounds.get(f.roundNumber)!; const k = r.kills.find((k: any) => k.tick === f.tick && k.attackerSteamId === f.targetSteamId); if (Math.abs(k.attackerPosZ - pl(r, f.steamId, f.tick)!.z) > 200) lvl++; } console.log("nuke missed_trade", nn, "zabójca na innym poziomie (dz>200)", lvl);
  let own4 = 0; const er = await prisma.finding.findMany({ where: { type: "early_rotation" } }); console.log("early_rotation s przed plantem", er.map((f) => (f.values as any)[0].value).sort((a, b) => a - b).join(" "), "widziani", er.map((f) => (f.values as any)[1].value).join(" "));
  await prisma.$disconnect(); })();
const m2 = (m: any, id: string) => m.name.get(id) ?? "";
