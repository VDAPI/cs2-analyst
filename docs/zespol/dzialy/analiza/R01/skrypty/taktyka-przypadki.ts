/* eslint-disable */
// @ts-nocheck
/** Wypisuje przypadki do ręcznej oceny. arg: typ [n na źródło | all] */
import { load, prisma, sample, pl, at, dist, blindLeft, smokeBetween, freezeEnd, type M, type R, type V } from "./taktyka-lib";
const typ = process.argv[2], n = process.argv[3] === "all" ? 999 : Number(process.argv[3] ?? 12);
const C = process.argv[4] === "krotko";
const s1 = (v: number) => v.toFixed(1), r0 = Math.round;
const ang = (a: any, b: V) => { const t = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; return r0(Math.abs(((t - a.yaw + 540) % 360) - 180)); };
function dump(m: M, f: any, i: number) {
  const r = m.rounds.get(f.roundNumber)!; const T = f.tick; const nm = (id: string | null) => (id ? (m.name.get(id) ?? id).slice(0, 10) : "-");
  const me = f.steamId; const fe = freezeEnd(r); const plant = r.bombs.find((b: any) => b.type === "PLANTED");
  const fr = at(r, T - 4)!; const side = fr.players.find((p) => p.steamId === me)!.team;
  const al = (s: string, t: number) => fr.players.filter((p) => p.team === s && (r.deathTick.get(p.steamId) ?? 1e9) > t).length;
  console.log(`\n### ${i} ${f.id} ${m.src} ${m.map} r${f.roundNumber} ${side} ${nm(me)} sev=${f.severity} rola=${f.role ?? "-"} | t=${s1((T - fe) / 64)}s po freeze${plant ? `, plant ${plant.site} ${s1((T - plant.tick) / 64)}s` : ", bez plantu"} | przed: T${al("T", T - 1)}vCT${al("CT", T - 1)} | wygrali ${r.winner} ${r.winReason} koniec +${s1((r.endTick - T) / 64)}s`);
  console.log("  " + f.detail);
  const k = r.kills.find((k: any) => k.tick === T) ?? null;
  if (k) { const kp = { x: k.attackerPosX, y: k.attackerPosY, z: k.attackerPosZ }, vp = { x: k.victimPosX, y: k.victimPosY, z: k.victimPosZ };
    const kk = pl(r, k.attackerSteamId, T);
    console.log(`  ZABÓJSTWO ${nm(k.attackerSteamId)} (${m.place(kp)}, hp ${kk?.health}, blind ${s1(blindLeft(r, k.attackerSteamId, T))}) -> ${nm(k.victimSteamId)} (${m.place(vp)}) ${k.weapon}${k.headshot ? " HS" : ""}${k.throughSmoke ? " DYM" : ""}${k.wallbang ? " WALL" : ""} odl ${r0(dist(kp, vp))} | ofiara blind ${s1(blindLeft(r, k.victimSteamId, T - 4))}`);
    for (const p of at(r, T)!.players) { if (!p.isAlive || p.team !== side || p.steamId === k.victimSteamId) continue;
      if (C && dist(p, vp) > 2500) continue;
      console.log(`   mate ${nm(p.steamId)}${p.steamId === me ? " <==" : ""} ${m.place(p)} hp${p.health} ${p.weapon} do ofiary ${r0(dist(p, vp))}/droga ${r0(m.nav.path(p, vp) ?? -1)} do zabójcy ${r0(dist(p, kp))}/droga ${r0(m.nav.path(p, kp) ?? -1)} dz ${r0(kp.z - p.z)} blind ${s1(blindLeft(r, p.steamId, T))} dym ${smokeBetween(r, p, kp, T) ? "TAK" : "-"}`); }
  }
  const foe = f.targetSteamId; const line: string[] = [];
  const [a, b, st] = typ === "early_rotation" || typ === "predictable_position" ? [-10, 10, 2] : typ === "missed_trade" ? C ? [-1, 4, 1] : [-2, 4.5, 0.5] : C ? [-6, 0, 3] : [-6, 1, 1];
  for (let q = a; q <= b; q += st) { const t = T + q * 64; if (t > r.endTick + 64) break; const F = at(r, t)!; const x = F.players.find((p) => p.steamId === me); const e = foe ? F.players.find((p) => p.steamId === foe) : null; if (!x) continue;
    const sees = F.players.filter((p) => p.team !== side && p.isAlive && p.spottedBy?.includes(me)).map((p) => nm(p.steamId)); const seen = x.spottedBy?.filter((id) => F.players.find((p) => p.steamId === id)?.team !== side).map(nm) ?? [];
    line.push(`   ${q >= 0 ? "+" : ""}${s1(q)}: ${x.isAlive ? `${m.place(x)} v${r0(Math.hypot(x.velX, x.velY) / 4)} hp${x.health} ${x.weapon} a${x.ammo}${blindLeft(r, me, t) > .1 ? ` BLIND${s1(blindLeft(r, me, t))}` : ""}` : "MARTWY"}${e ? ` | wróg ${e.isAlive ? `${m.place(e)} v${r0(Math.hypot(e.velX, e.velY) / 4)} odl ${r0(dist(x, e))} kąt ${ang(x, e)}` : "MARTWY"}` : ""}${C && !sees.length && !seen.length ? "" : ` | widzi [${sees}] widziany [${seen}]`}`); }
  console.log(line.join("\n"));
  const [ea, eb] = typ === "missed_trade" ? [-4, 7] : typ === "early_rotation" ? [-12, 60] : [-12, 5];
  const ev: [number, string][] = [];
  const W = (t: number) => t >= T + ea * 64 && t <= T + eb * 64;
  for (const k of r.kills) if (W(k.tick)) ev.push([k.tick, `KILL ${nm(k.attackerSteamId)}>${nm(k.victimSteamId)}(${m.place({ x: k.victimPosX, y: k.victimPosY, z: k.victimPosZ })})`]);
  for (const d of r.damages) if (!(C && d.dmgHealth < 5) && W(d.tick) && (d.attackerSteamId === me || d.victimSteamId === me)) ev.push([d.tick, `${nm(d.attackerSteamId)}-${d.dmgHealth}->${nm(d.victimSteamId)} ${d.weapon}`]);
  const sh = new Map<string, number[]>(); for (const s of r.shots) if (W(s.tick) && s.steamId === me) { const k = `${s.weapon}@${Math.floor((s.tick - T) / 64)}`; sh.set(k, [...(sh.get(k) ?? []), s.tick]); }
  for (const [k, v] of sh) ev.push([v[0], `strzał ${k.split("@")[0]}x${v.length}`]);
  for (const x of r.reloads) if (W(x.tick) && x.steamId === me) ev.push([x.tick, `RELOAD`]);
  if (!C) for (const g of r.grenades) if (W(g.tick) && ["FLASH", "SMOKE", "MOLOTOV"].includes(g.grenadeType)) ev.push([g.tick, `${g.grenadeType} ${nm(g.throwerSteamId)}(${m.place({ x: g.landPosX, y: g.landPosY, z: g.landPosZ })})`]);
  for (const b of r.bombs) if (W(b.tick)) ev.push([b.tick, `BOMBA ${b.type} ${nm(b.playerSteamId)}`]);
  console.log("  zd: " + ev.sort((a, b) => a[0] - b[0]).map((e) => `${s1((e[0] - T) / 64)} ${e[1]}`).join("; "));
}
(async () => {
  const ms = await load(); const by = new Map(ms.map((m) => [m.id, m]));
  const F = await prisma.finding.findMany({ where: { type: typ }, orderBy: [{ matchId: "asc" }, { roundNumber: "asc" }, { tick: "asc" }, { steamId: "asc" }] });
  if (process.argv[5]) { let j = 0; for (const id of process.argv[5].split(",")) { const f = F.find((f) => f.id === id)!; dump(by.get(f.matchId)!, f, ++j); } await prisma.$disconnect(); return; }
  let i = 0; for (const src of ["pro", "pub"]) { const xs = F.filter((f) => (by.get(f.matchId)!.src === "pro") === (src === "pro")); for (const f of sample(xs, Math.min(n, xs.length), 20261222)) dump(by.get(f.matchId)!, f, ++i); }
  await prisma.$disconnect();
})();
