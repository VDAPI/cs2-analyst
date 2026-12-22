/* eslint-disable */
// @ts-nocheck
import { load, prisma, TYPES, analyzeTactics, loadTacticsInput, getMapPlaces, pl, at, dist } from "./taktyka-lib";
(async () => {
  console.time("load"); const ms = await load(); console.timeEnd("load");
  const F = await prisma.finding.findMany({ where: { type: { in: TYPES } } });
  // 1. zgodność symulacji z bazą
  let same = 0, sim = 0; const keys = new Set(F.map((f) => `${f.matchId}|${f.steamId}|${f.type}|${f.roundNumber}|${f.tick}`));
  for (const m of ms) { const inp = (await loadTacticsInput(prisma, m.id))!; const sites = (await getMapPlaces(prisma, m.map)).sites;
    for (const p of analyzeTactics(inp, { sites })) for (const x of p.moments) if (TYPES.includes(x.type)) { sim++; if (keys.has(`${m.id}|${p.steamId}|${x.type}|${x.roundNumber}|${x.tick}`)) same++; } }
  console.log("findings", F.length, "sim", sim, "same", same);
  // flash semantyka
  const m0 = ms[0]; const r0 = [...m0.rounds.values()].find((r) => r.frames.some((f) => f.players.some((p) => p.flashDuration > 2)))!;
  const id = r0.frames.flatMap((f) => f.players).find((p) => p.flashDuration > 2)!.steamId;
  const s = r0.frames.map((f) => [f.tick - r0.startTick, f.players.find((p) => p.steamId === id)?.flashDuration]); const i0 = s.findIndex((x) => (x[1] as number) > 2);
  console.log("flash", s.slice(i0 - 1, i0 + 120).filter((_, i) => i % 8 === 0).map((x) => x.join(":")).join(" "));
  // granat: tick = detonacja? 
  const g = r0.grenades.find((g: any) => g.grenadeType === "SMOKE"); if (g) { const sh = r0.shots.filter((s: any) => /smoke/i.test(s.weapon) && s.steamId === g.throwerSteamId); console.log("smoke tick", g.tick, "throw shots", sh.map((s: any) => s.tick)); }
  const by = new Map(ms.map((m) => [m.id, m]));
  // 2. śmierć → ile ustaleń
  const deaths = new Map<string, string[]>();
  const DT = ["untraded_death","entry_death","lurk_death","postplant_death","retake_solo","isolated_aggression"];
  for (const f of F) if ([...DT, "missed_trade"].includes(f.type)) { const k = `${f.matchId}|${f.roundNumber}|${f.tick}|${f.targetSteamId}`; deaths.set(k, [...(deaths.get(k) ?? []), f.type]); }
  const combo: Record<string, { pro: number; pub: number }> = {};
  for (const [k, v] of deaths) { const c = v.sort().join("+"); (combo[c] ??= { pro: 0, pub: 0 })[by.get(k.split("|")[0])!.src === "pro" ? "pro" : "pub"]++; }
  console.table(combo);
  // 3. ten sam gracz, runda, kilka sekund
  let burst = { pro: 0, pub: 0 }; const mt = F.filter((f) => f.type === "missed_trade").sort((a, b) => a.tick - b.tick);
  for (const f of mt) if (mt.some((g) => g !== f && g.matchId === f.matchId && g.steamId === f.steamId && g.roundNumber === f.roundNumber && g.tick < f.tick && f.tick - g.tick <= 5 * 64)) burst[by.get(f.matchId)!.src === "pro" ? "pro" : "pub"]++;
  console.log("missed_trade drugi w ≤5 s", burst);
  // także inne ustalenia: gracz missed_trade i sam ginie z untraded w ≤ 8 s
  // rozkłady value
  for (const t of TYPES) { const v = (s: string) => F.filter((f) => f.type === t && (by.get(f.matchId)!.src === "pro") === (s === "pro")).map((f) => (f.values as any)[0]?.value ?? 0).sort((a: number, b: number) => a - b);
    for (const s of ["pro", "pub"]) { const x = v(s); console.log(t, s, "n", x.length, "p10/50/90", x[Math.floor(x.length * .1)], x[Math.floor(x.length / 2)], x[Math.floor(x.length * .9)]); } }
  await prisma.$disconnect();
})();
