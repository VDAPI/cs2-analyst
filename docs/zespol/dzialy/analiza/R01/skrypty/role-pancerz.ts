/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
import { decodeRoundTicks } from "@/lib/replay/round-ticks";
const db = new PrismaClient();
async function main() {
  const fs = await db.finding.findMany({ where: { type: "death_with_money" }, orderBy: [{ matchId: "asc" }, { roundNumber: "asc" }] });
  for (const f of fs) {
    const r = await db.round.findFirst({ where: { matchId: f.matchId, number: f.roundNumber }, include: { ticks: true, players: true } });
    const fr = decodeRoundTicks({ ...r!.ticks!, data: new Uint8Array(r!.ticks!.data) } as any);
    let max = 0, d = 0, name = "", prev: any = null; const guns = new Set<string>();
    for (const x of fr) { const p = x.players.find((q) => q.steamId === f.steamId); if (!p?.isAlive) continue; name = p.name; if (p.armor > max) max = p.armor; guns.add(p.weapon.replace("weapon_", "")); if (prev && Math.hypot(p.velX, p.velY) <= 400) d += Math.hypot(p.x - prev.x, p.y - prev.y) < 40 ? Math.hypot(p.x - prev.x, p.y - prev.y) : 0; prev = p; }
    const e = r!.players.find((q) => q.steamId === f.steamId)!;
    console.log(f.id, `r${f.roundNumber}`, name.slice(0, 12), `${e.equipValue}/${e.money}`, "pancerz", max, "droga", Math.round(d), [...guns].join(","));
  }
  await db.$disconnect();
}
main();
