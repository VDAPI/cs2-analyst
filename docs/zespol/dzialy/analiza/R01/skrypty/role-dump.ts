/* eslint-disable */
// @ts-nocheck
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm order by src, id`);
  for (const m of mm) {
    console.log(`\n### ${m.src} ${m.map} r=${m.rounds} ${m.id}`);
    const pl = await db.matchPlayer.findMany({ where: { matchId: m.id }, orderBy: [{ team: "asc" }, { kills: "desc" }] });
    const ns = await db.normSample.findMany({ where: { matchId: m.id } });
    for (const p of pl) {
      const g = (s: string) => ns.find((n) => n.steamId === p.steamId && n.side === s);
      const f = (s: string) => {
        const n = g(s); const q = n?.profile as any; if (!q) return `${s}:-`;
        return `${s}:${(n!.role ?? "-").padEnd(7)} r${q.rounds} awp${q.awpKills}/${q.kills} fc${q.firstContacts} ct${q.contactTimeS} td${q.teamDistance} site${q.siteRounds}/${q.spotRounds} mid${q.midRounds} z${q.zones.A}/${q.zones.B}/${q.zones.mid} rot${q.rotations} iso${q.isolatedRounds} ${top(q.roundSpots)}`;
      };
      console.log(`${p.team} ${p.name.slice(0, 14).padEnd(14)} ${String(g("all")?.role).padEnd(8)}\n     ${f("T")}\n     ${f("CT")}`);
    }
  }
  await db.$disconnect();
}
function top(rs: any[]) { const c = new Map<string, number>(); for (const r of rs) c.set(r.place ?? "?", (c.get(r.place ?? "?") ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([p, n]) => p + n).join(" "); }
main();
