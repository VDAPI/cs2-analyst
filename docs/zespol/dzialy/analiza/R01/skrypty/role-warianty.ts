/* eslint-disable */
// @ts-nocheck
// Zgodnosc rol z danymi + symulacja reguly rol. Niezalezne miary: rundy z AWP w reku (>=2 s), pojedynki otwierajace, odleglosc, jedna strefa.
import { PrismaClient } from "@prisma/client";
import { decodeRoundTicks } from "@/lib/replay/round-ticks";
import { writeFileSync } from "node:fs";
const db = new PrismaClient();
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };
const NADE = /hegrenade|inferno|molotov|incgrenade|flashbang|smoke|decoy/;
async function main() {
  const mm: any[] = await db.$queryRawUnsafe(`select * from mm order by src, id`);
  const rows: any[] = []; let fcAll = 0, fcNade = 0;
  for (const m of mm) {
    const pl = await db.matchPlayer.findMany({ where: { matchId: m.id }, orderBy: { team: "asc" } });
    const ns = await db.normSample.findMany({ where: { matchId: m.id } });
    const rounds = await db.round.findMany({ where: { matchId: m.id }, include: { ticks: true, kills: { orderBy: { tick: "asc" } }, damages: { orderBy: { tick: "asc" } } } });
    const awp: Record<string, number> = {}, op: Record<string, number> = {}, side: Record<string, Record<number, string>> = {};
    for (const r of rounds) {
      if (!r.ticks) continue;
      const cnt = new Map<string, number>();
      for (const f of decodeRoundTicks({ ...r.ticks, data: new Uint8Array(r.ticks.data) } as any)) for (const p of f.players) { (side[p.steamId] ??= {})[r.number] = p.team; if (p.isAlive && /awp/i.test(p.weapon)) cnt.set(p.steamId, (cnt.get(p.steamId) ?? 0) + 1); }
      for (const [id, n] of cnt) if (n >= 32) { const k = `${id}|${side[id][r.number]}`; awp[k] = (awp[k] ?? 0) + 1; }
      const k = r.kills.find((x) => x.attackerSteamId !== x.victimSteamId && side[x.attackerSteamId]?.[r.number] !== side[x.victimSteamId]?.[r.number]);
      if (k) for (const id of [k.attackerSteamId, k.victimSteamId]) { const kk = `${id}|${side[id]?.[r.number]}`; op[kk] = (op[kk] ?? 0) + 1; }
      const d = r.damages.find((x) => x.attackerSteamId && x.tick <= r.endTick && side[x.attackerSteamId]?.[r.number] !== side[x.victimSteamId]?.[r.number]);
      if (d) { fcAll++; if (NADE.test(d.weapon)) fcNade++; }
    }
    for (const s of ["T", "CT"]) for (const team of ["CT", "T"]) {
      const ms = pl.filter((p) => p.team === team).map((p) => { const n = ns.find((x) => x.steamId === p.steamId && x.side === s); return n ? { p, role: n.role as string, q: n.profile as any } : null; }).filter((x): x is any => !!x && x.q.spotRounds > 0);
      for (const x of ms) {
        const k = `${x.p.steamId}|${s}`; const o = ms.filter((y) => y !== x);
        const ratio = x.q.teamDistance / med(o.map((y) => y.q.teamDistance)); const farthest = o.every((y) => y.q.teamDistance <= x.q.teamDistance);
        rows.push({ src: m.src, map: m.map, side: s, team: `${m.id}|${team}`, name: x.p.name, id: x.p.steamId, role: x.role, rounds: x.q.rounds, awp: (awp[k] ?? 0) / x.q.rounds, awpN: awp[k] ?? 0, awpK: x.q.awpKills, op: op[k] ?? 0, fc: x.q.firstContacts, dist: x.q.teamDistance, ratio, farthest, one: Math.max(x.q.zones.A, x.q.zones.B) / x.q.spotRounds, spots: x.q.spotRounds, site: x.q.siteRounds });
      }
    }
  }
  for (const g of new Set(rows.map((r) => r.team + r.side))) {
    const t = rows.filter((r) => r.team + r.side === g);
    // regula probna: AWP w reku >= 40% rund strony (jeden, najwiecej) albo dzisiejsza regula; lurk = najdalej, >= 1.8x mediany reszty i >= 450 u; anchor = jedna strefa >= 70% rund
    const a = t.filter((r) => r.awp >= 0.4 || r.role === "awp").sort((x, y) => y.awp - x.awp || y.awpK - x.awpK)[0];
    const lurk = t.filter((r) => r !== a && r.side === "T" && r.farthest && r.ratio >= 1.8 && r.dist >= 450)[0];
    const ent = t.filter((r) => r !== a && r !== lurk && r.side === "T" && r.op / r.rounds >= 0.25).sort((x, y) => y.op - x.op || y.fc - x.fc)[0];
    const topOp = Math.max(...t.filter((r) => r !== a).map((r) => r.op));
    for (const r of t) {
      r.nowa = r === a ? "awp" : r === lurk ? "lurk" : r === ent ? "entry" : r.side === "T" ? "support" : r.one >= 0.7 ? "anchor" : r.role === "mid" ? "mid" : r.role === "anchor" ? "rotator" : r.role;
      // zgodnosc dzisiejszej roli z danymi
      r.zgodna = r.role === "awp" ? (r.awp >= 0.25 || r.awpK >= 5) : r.awp >= 0.4 ? false : r === lurk ? false : r.role === "entry" ? r.op >= topOp : r.role === "anchor" ? r.one >= 0.7 : true;
    }
  }
  for (const r of rows) console.log(`${r.src.padEnd(6)} ${r.map.slice(3, 8)} ${r.side.padEnd(2)} ${r.name.slice(0, 13).padEnd(13)} ${r.role.padEnd(8)} ${r.zgodna ? "ok " : "ZLE"} -> ${r.nowa.padEnd(8)} AWP ${r.awpN}/${r.rounds} op ${r.op} fc ${r.fc} dist ${r.dist} x${r.ratio.toFixed(1)} strefa ${Math.round(r.one * 100)}% site ${r.site}/${r.spots}`);
  const cnt = (f: (r: any) => boolean, k: string) => { const o: any = {}; for (const r of rows.filter(f)) o[r[k]] = (o[r[k]] ?? 0) + 1; return JSON.stringify(o); };
  for (const p of ["pro", "pub"]) for (const s of ["T", "CT"]) { const f = (r: any) => (r.src === "pro") === (p === "pro") && r.side === s && r.src !== "valve"; const x = rows.filter(f); console.log(p, s, "dzis", cnt(f, "role"), "| nowa", cnt(f, "nowa"), "| zgodnych", x.filter((r) => r.zgodna).length, "/", x.length); }
  console.log("pierwsze obrazenia rundy od granatu:", fcNade, "/", fcAll, "| max dist T:", Math.max(...rows.filter((r) => r.side === "T").map((r) => r.dist)));
  writeFileSync("/home/user/audit/skrypty/role-wyniki.json", JSON.stringify(rows));
  await db.$disconnect();
}
main();
