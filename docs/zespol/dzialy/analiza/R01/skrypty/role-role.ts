/* eslint-disable */
// @ts-nocheck
// Role: trzymanie AWP, pojedynki otwierajace, stabilnosc miejsca, warianty regul.
import { PrismaClient } from "@prisma/client";
import { decodeRoundTicks } from "@/lib/replay/round-ticks";
const db = new PrismaClient();
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm order by src, id`);
  const hist: Record<string, Record<string, number>> = {};
  for (const m of mm) {
    const pl = await db.matchPlayer.findMany({ where: { matchId: m.id }, orderBy: { team: "asc" } });
    const ns = await db.normSample.findMany({ where: { matchId: m.id } });
    const rounds = await db.round.findMany({ where: { matchId: m.id }, include: { ticks: true, kills: { orderBy: { tick: "asc" } } } });
    const awp: Record<string, number> = {}, op: Record<string, number> = {}, side: Record<string, Record<number, string>> = {};
    for (const r of rounds) {
      if (!r.ticks) continue;
      const fr = decodeRoundTicks({ ...r.ticks, data: new Uint8Array(r.ticks.data) } as any);
      const cnt = new Map<string, [number, number]>();
      for (const f of fr) for (const p of f.players) { (side[p.steamId] ??= {})[r.number] = p.team; if (!p.isAlive) continue; const c = cnt.get(p.steamId) ?? [0, 0]; c[1]++; if (/awp/i.test(String((p as any).weapon ?? (p as any).activeWeapon))) c[0]++; cnt.set(p.steamId, c); }
      for (const [id, [a, n]] of cnt) if (a / n >= 0.2) awp[`${id}|${side[id][r.number]}`] = (awp[`${id}|${side[id][r.number]}`] ?? 0) + 1;
      const k = r.kills.find((x) => x.attackerSteamId !== x.victimSteamId && x.weapon !== "world");
      if (k) for (const id of [k.attackerSteamId, k.victimSteamId]) { const s = side[id]?.[r.number]; op[`${id}|${s}`] = (op[`${id}|${s}`] ?? 0) + 1; }
    }
    console.log(`\n## ${m.src} ${m.map}`);
    for (const s of ["T", "CT"]) for (const team of ["CT", "T"]) {
      const ms = pl.filter((p) => p.team === team).map((p) => { const n = ns.find((x) => x.steamId === p.steamId && x.side === s); return n ? { p, role: n.role, q: n.profile as any } : null; }).filter((x): x is any => !!x && x.q.spotRounds > 0);
      if (!ms.length) continue;
      const far = [...ms].sort((a, b) => b.q.teamDistance - a.q.teamDistance);
      const ratio = far[0].q.teamDistance / med(far.slice(1).map((x) => x.q.teamDistance));
      for (const x of ms) {
        const h = (hist[`${m.src === "pro" ? "pro" : "pub"} ${s}`] ??= {}); h[x.role] = (h[x.role] ?? 0) + 1;
        const k = `${x.p.steamId}|${s}`; const one = Math.max(x.q.zones.A, x.q.zones.B);
        console.log(`${s} ${x.p.name.slice(0, 12).padEnd(12)} ${String(x.role).padEnd(8)} rund ${x.q.rounds} AWPrund ${awp[k] ?? 0} awpK ${x.q.awpKills}/${x.q.kills} opening ${op[k] ?? 0} fc ${x.q.firstContacts} dist ${x.q.teamDistance}${x === far[0] ? ` NAJDALEJ x${ratio.toFixed(1)}` : ""}${s === "CT" ? ` jednaStrefa ${one}/${x.q.spotRounds} site ${x.q.siteRounds}` : ""}`);
      }
    }
  }
  console.log(hist);
  await db.$disconnect();
}
main();
