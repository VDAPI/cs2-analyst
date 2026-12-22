/* eslint-disable */
// @ts-nocheck
import { loadMatches, detect, prisma, T } from "./dzwiek-lib";
(async () => {
  const ms = await loadMatches();
  const f = await prisma.finding.findMany({ where: { type: { in: ["noise", "jump"] } }, select: { id: true, matchId: true, steamId: true, roundNumber: true, tick: true, type: true, costly: true } });
  const key = (a: any) => [a.type, a.matchId, a.steamId, a.roundNumber, a.tick].join("|");
  const db = new Set(f.map(key));
  for (const m of ms) {
    const ep = detect(m);
    const ks = new Set(ep.map((e) => key({ type: e.type, matchId: m.id, steamId: e.id, roundNumber: e.r.number, tick: e.from })));
    const mine = f.filter((x) => x.matchId === m.id);
    const last = Math.max(...m.rounds.map(r => r.number));
    const n = ep.filter((e) => e.type === "noise");
    // ostatnia runda z noise w bazie, per gracz
    const lr = [...new Set(mine.map(x => x.steamId))].map(s => Math.max(0, ...mine.filter(x => x.steamId === s && x.type === "noise").map(x => x.roundNumber)));
    console.log(m.map, m.src, "rounds", last, "noise all", n.length, "jump", ep.length - n.length, "| DB", mine.length, "DB covered by copy", mine.filter((x) => ks.has(key(x))).length, "| last noise round per player", lr.sort((a, b) => a - b).join(","));
  }
  await prisma.$disconnect();
})();
