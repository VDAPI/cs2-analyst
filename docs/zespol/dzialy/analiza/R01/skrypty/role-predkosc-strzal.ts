/* eslint-disable */
// @ts-nocheck
// Predkosc zapisana przy strzale vs policzona z pozycji w RoundTicks (ta sama chwila).
import { PrismaClient } from "@prisma/client";
import { decodeRoundTicks } from "@/lib/replay/round-ticks";
const db = new PrismaClient();
const q = (s: number[], p: number) => { s.sort((a, b) => a - b); return Math.round(s[Math.floor((s.length - 1) * p)] * 100) / 100; };
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm`);
  for (const m of mm) {
    const rs = await db.round.findMany({ where: { matchId: m.id }, include: { ticks: true, shots: true } });
    const kShot: number[] = [], kTick: number[] = [];
    for (const r of rs) {
      if (!r.ticks) continue;
      const fr = decodeRoundTicks({ ...r.ticks, data: new Uint8Array(r.ticks.data) } as any);
      const at = (t: number) => Math.round((t - fr[0].tick) / 4);
      for (const s of r.shots) { const i = at(s.tick); const a = fr[i - 1]?.players.find((p) => p.steamId === s.steamId), b = fr[i + 1]?.players.find((p) => p.steamId === s.steamId); if (!a || !b) continue; const real = Math.hypot(b.x - a.x, b.y - a.y) * 8; if (real > 100 && real < 260) kShot.push(Math.hypot(s.velX, s.velY) / real); }
      for (let i = 1; i + 1 < fr.length; i += 16) for (const p of fr[i].players) { const a = fr[i - 1].players.find((x) => x.steamId === p.steamId), b = fr[i + 1].players.find((x) => x.steamId === p.steamId); if (!a || !b || !p.isAlive) continue; const real = Math.hypot(b.x - a.x, b.y - a.y) * 8; if (real > 100 && real < 260) kTick.push(Math.hypot(p.velX, p.velY) / real); }
    }
    console.log(m.src, m.map, "RoundTicks vel/rzecz. mediana", q(kTick, .5), "n", kTick.length, "| ShotEvent vel/rzecz.", q(kShot, .5), "p25-p75", q(kShot, .25), q(kShot, .75), "n", kShot.length);
  }
  await db.$disconnect();
}
main();
