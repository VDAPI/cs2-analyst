/* eslint-disable */
// @ts-nocheck
import { load, prisma, pl, at, dist, d2, TYPES } from "./taktyka-lib";
(async () => { const ms = await load(); const by = new Map(ms.map((m) => [m.id, m]));
  const F = await prisma.finding.findMany({ where: { type: { in: TYPES } } });
  // A. prędkość: zapisana vs z pozycji
  for (const m of ms) { const rat: number[] = []; let mx = 0; for (const r of m.rounds.values()) for (let i = 1; i < r.frames.length; i += 7) for (const p of r.frames[i].players) { const q = r.frames[i - 1].players.find((x) => x.steamId === p.steamId); if (!q || !p.isAlive || !q.isAlive) continue; const real = d2(p, q) * 64 / (r.frames[i].tick - r.frames[i - 1].tick); const v = Math.hypot(p.velX, p.velY); if (real > 100 && real < 300) { rat.push(v / real); mx = Math.max(mx, v); } }
    rat.sort((a, b) => a - b); console.log(m.src, m.map, "v zapisana / v z pozycji: mediana", rat[rat.length >> 1]?.toFixed(2), "n", rat.length); }
  // B. spotting: ofiara trafienia z broni palnej – czy strzelec jest w spottedBy (±1 klatka)
  for (const m of ms) { let n = 0, s = 0, s1 = 0; for (const r of m.rounds.values()) for (const d of r.damages) { if (!d.attackerSteamId || /grenade|inferno|molotov|world|c4|knife/i.test(d.weapon)) continue; n++; if (pl(r, d.victimSteamId, d.tick)?.spottedBy?.includes(d.attackerSteamId)) s++; let ok = false; for (let t = d.tick - 32; t <= d.tick + 32; t += 4) if (pl(r, d.victimSteamId, t)?.spottedBy?.includes(d.attackerSteamId)) ok = true; if (ok) s1++; } console.log(m.src, m.map, "trafienia", n, "strzelec widzi w tej klatce", (s / n * 100).toFixed(0) + "%", "±0,5 s", (s1 / n * 100).toFixed(0) + "%"); }
  // C. ustalenia o graczu, który w klatkach nie żyje; oraz najbliższy partner martwy
  let dead: any = {}; for (const f of F) { const m = by.get(f.matchId)!; const r = m.rounds.get(f.roundNumber)!; const p = pl(r, f.steamId, f.tick - 4); if (!p?.isAlive) { const k = `${m.src}|${f.type}|${m.name.get(f.steamId)}`; dead[k] = (dead[k] ?? 0) + 1; } }
  console.log("ustalenia o martwym", dead);
  // D. gracze martwi bez wiersza Kill
  for (const m of ms) { const c: Record<string, number> = {}; for (const r of m.rounds.values()) { for (const p of at(r, r.endTick)?.players ?? []) if (!p.isAlive && !(r.deathTick.get(p.steamId)! <= r.endTick)) { const n = m.name.get(p.steamId) ?? "poza składem"; c[n] = (c[n] ?? 0) + 1; } } console.log(m.src, m.map, "martwi bez Kill (rund)", c); }
  await prisma.$disconnect(); })();
