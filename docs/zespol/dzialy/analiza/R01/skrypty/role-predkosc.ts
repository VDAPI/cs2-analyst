/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
import { decodeRoundTicks } from "@/lib/replay/round-ticks";
const db = new PrismaClient();
const q = (s: number[], p: number) => Math.round(s[Math.floor((s.length - 1) * p)]);
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm`);
  for (const m of mm) {
    const r = await db.round.findFirst({ where: { matchId: m.id, number: 3 }, include: { ticks: true } });
    const fr = decodeRoundTicks({ ...r!.ticks!, data: new Uint8Array(r!.ticks!.data) } as any);
    const v: number[] = [], st: number[] = [], dt: number[] = []; const prev = new Map<string, any>();
    fr.forEach((f, i) => { if (i) dt.push(f.tick - fr[i - 1].tick); for (const p of f.players) { if (!p.isAlive) continue; const o = prev.get(p.steamId); const s = Math.hypot(p.velX, p.velY); if (s > 20) v.push(s); if (o) { const d = Math.hypot(p.x - o.x, p.y - o.y); if (d > 1) st.push(d * 16); } prev.set(p.steamId, p); } });
    v.sort((a, b) => a - b); st.sort((a, b) => a - b); dt.sort((a, b) => a - b);
    console.log(m.src, m.map, "vel p50/p90/p99", q(v, .5), q(v, .9), q(v, .99), "| z pozycji", q(st, .5), q(st, .9), q(st, .99), "| krok tickow", q(dt, .5), q(dt, .99));
  }
  await db.$disconnect();
}
main();
