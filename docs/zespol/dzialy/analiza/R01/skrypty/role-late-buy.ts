/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const PRICE: Record<string, number> = { "AK-47": 2700, M4A4: 2900, "M4A1-S": 2900, AWP: 4750, FAMAS: 1950, "Galil AR": 1800, "SSG 08": 1700, MP9: 1250, "MAC-10": 1050 };
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm order by src, id`);
  for (const m of mm) {
    const rounds = await db.round.findMany({ where: { matchId: m.id }, include: { players: true, kills: true, shots: { select: { steamId: true, weapon: true } } }, orderBy: { number: "asc" } });
    let deaths = 0, low = 0, own = 0, lateSpend = 0; const ex: string[] = [];
    for (const r of rounds) {
      if (r.number === 1 || r.number === 13) continue;
      const nx = rounds.find((x) => x.number === r.number + 1);
      for (const k of r.kills) {
        const q = r.players.find((p) => p.steamId === k.victimSteamId); if (!q) continue; deaths++;
        const inv = (k.victimInventory as string[]) ?? []; const gun = inv.filter((w) => PRICE[w]).sort((a, b) => PRICE[b] - PRICE[a])[0];
        if (gun && q.equipValue < PRICE[gun]) {
          low++;
          const n = nx?.players.find((p) => p.steamId === k.victimSteamId);
          const spent = n ? q.money - n.money : 0; // zeszlo z konta mimo dochodu >= 0
          if (n && q.money + 1400 - (n.money + n.equipValue) >= 1000) { lateSpend++; ex.push(`r${r.number} ${k.victimName} ${q.equipValue}/${q.money} ${gun} -> ${n.equipValue}/${n.money}`); }
        }
      }
    }
    console.log(`${m.src} ${m.map}: smierci ${deaths}, bron drozsza niz caly sprzet z pomiaru ${low}, na pewno kupil po pomiarze ${lateSpend}`); console.log("   " + ex.slice(0, 12).join("\n   "));
  }
  await db.$disconnect();
}
main();
