/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm order by src, id`);
  for (const m of mm) {
    const rounds = await db.round.findMany({ where: { matchId: m.id }, include: { players: true, kills: true, shots: { select: { steamId: true, weapon: true } } }, orderBy: { number: "asc" } });
    const pl = await db.matchPlayer.findMany({ where: { matchId: m.id } });
    const fs = await db.finding.findMany({ where: { matchId: m.id, type: "death_with_money" }, orderBy: { roundNumber: "asc" } });
    console.log(`## ${m.src} ${m.map}`);
    for (const f of fs) {
      const r = rounds.find((x) => x.number === f.roundNumber)!; const nx = rounds.find((x) => x.number === f.roundNumber + 1);
      const me = pl.find((p) => p.steamId === f.steamId)!;
      const e = (x: any, id: string) => { const q = x?.players.find((p: any) => p.steamId === id); return q ? `${q.equipValue}/${q.money}` : "-"; };
      const k = r.kills.find((x) => x.victimSteamId === f.steamId);
      const team = pl.filter((p) => p.team === me.team && p.steamId !== f.steamId).map((p) => e(r, p.steamId)).join(" ");
      const nades = r.shots.filter((s) => s.steamId === f.steamId && /grenade|flash|molotov|decoy/.test(s.weapon)).map((s) => s.weapon.replace(/weapon_|grenade/g, ""));
      const guns = r.shots.filter((s) => s.steamId === f.steamId && !/grenade|flash|molotov|decoy|knife/.test(s.weapon)).length;
      console.log(`${f.id} r${f.roundNumber} ${me.name.slice(0, 12)} ${f.severity} ${e(r, f.steamId)} nast ${e(nx, f.steamId)} | team ${team} | inv ${JSON.stringify(k?.victimInventory)?.replace(/"|weapon_/g, "")} | rzucil ${nades.join(",")} | strzaly ${guns} | wynik ${r.winner}`);
    }
  }
  await db.$disconnect();
}
main();
