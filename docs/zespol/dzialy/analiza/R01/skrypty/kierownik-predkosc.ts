/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
import { decodeRoundTicks } from "/home/user/cs2-analyst/src/lib/replay/round-ticks";
const p = new PrismaClient();
(async () => {
  const med = (a: number[]) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  for (const m of await p.match.findMany({ select: { id: true, map: true } })) {
    const r = await p.round.findFirstOrThrow({ where: { matchId: m.id, number: 5 }, include: { ticks: true, shots: true } });
    const fr = decodeRoundTicks({ ...r.ticks!, data: new Uint8Array(r.ticks!.data) });
    const pos: number[] = [], stored: number[] = [], ratio: number[] = [];
    for (let i = 5; i < fr.length; i++) for (const q of fr[i].players) {
      const o = fr[i - 1].players.find((z) => z.steamId === q.steamId); if (!o?.isAlive || !q.isAlive) continue;
      const real = Math.hypot(q.x - o.x, q.y - o.y) * 64 / (fr[i].tick - fr[i - 1].tick), v = Math.hypot(q.velX, q.velY);
      if (real > 100) { pos.push(real); stored.push(v); ratio.push(v / real); }
    }
    const sv = r.shots.map((s) => Math.hypot(s.velX, s.velY)).filter((v) => v > 50);
    console.log(m.map, "n", ratio.length, "z pozycji", med(pos).toFixed(0), "w klatkach", med(stored).toFixed(0), "stosunek", med(ratio).toFixed(2), "| max strzał", Math.max(...sv).toFixed(0));
  }
  await p.$disconnect();
})();
