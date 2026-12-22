/* eslint-disable */
// @ts-nocheck
import { readFileSync } from "node:fs"; import { createHash } from "node:crypto";
import { fiz } from "./dzwiek-skok";
// uzycie: dzwiek-dossier.ts <typ> <n na grupę> [seed]   | dzwiek-dossier.ts id <findingId...>
import { loadMatches, detect, prisma, dist, sp, maxS, T, type P } from "./dzwiek-lib";
(async () => {
  const [typ, n, seed = "s1"] = process.argv.slice(2);
  let rows: any[];
  if (typ === "id") rows = await prisma.$queryRawUnsafe(`select f.*, mm.src, mm.map from "Finding" f join mm on mm.id=f."matchId" where f.id in (${process.argv.slice(3).map((x) => `'${x}'`).join(",")})`);
  else if (typ === "json") rows = JSON.parse(readFileSync(n, "utf8")).filter((x: any) => x.type === (process.argv[5] ?? "noise")).map((x: any) => ({ ...x, h: createHash("md5").update(seed + x.matchId + x.id + x.tick).digest("hex") })).sort((a: any, b: any) => (a.h < b.h ? -1 : 1)).filter(((c: any) => (x: any) => (c[x.pro] = (c[x.pro] ?? 0) + 1) <= Number(process.argv[6] ?? 10))({})).sort((a: any, b: any) => Number(b.pro) - Number(a.pro)).map((x: any) => ({ id: `${x.matchId.slice(0, 9)}/r${x.r}/${x.tick}`, matchId: x.matchId, src: x.pro ? "pro" : "pub", map: "", roundNumber: x.r, steamId: x.id, type: x.type, tick: x.tick, end: x.end, costly: !!x.hit, values: [{ value: x.dur }], roundTime: 0 }));
  else rows = await prisma.$queryRawUnsafe(`select * from (select f.*, mm.src, mm.map, row_number() over (partition by (mm.src='pro') order by md5(f.id||'${seed}')) rn from "Finding" f join mm on mm.id=f."matchId" where type='${typ}') x where rn<=${Number(n)} order by (src='pro') desc, rn`);
  const ms = await loadMatches();
  rows.forEach((f, i) => {
    const m = ms.find((x) => x.id === f.matchId)!, r = m.rounds.find((x) => x.number === f.roundNumber)!;
    const id = f.steamId, eps = detectCached(m), nm = (s: string | null) => (s ? (m.names.get(s) ?? s).slice(0, 10) : "świat");
    const e = eps.find((x) => x.type === f.type && x.r === r && x.id === id && x.from === f.tick) ?? ({ type: f.type, r, from: f.tick, endTick: f.end, s: r.frames.findIndex((q) => q.tick >= f.tick), id, e: r.frames.findIndex((q) => q.tick >= f.end), knew: true, enemy: "" } as any);
    const same = eps.filter((x) => x.type === f.type && x.r === r && x.id === id);
    const k0 = r.frames.findIndex((fr) => fr.tick >= f.tick), team = r.index[k0].get(id)!.team;
    const rt = (t: number) => ((t - f.tick) / T).toFixed(1);
    console.log(`\n### ${i + 1}. ${f.id} ${m.src} ${m.map} r${r.number} rt=${f.roundTime}s ${nm(id)} ${team} val=${JSON.stringify(f.values[0]?.value)} costly=${f.costly} knew=${e.knew} enemy=${nm(e.enemy)} runda wygrana:${r.winner} ${e.type === "jump" ? "FIZYKA " + JSON.stringify(fiz(e)) : ""} | realny bieg w epizodzie: ${share(r, e)} | epizody w rundzie (s): ${same.map((x) => ((x.from - f.tick) / T).toFixed(1)).join(" ")}`);
    const bp = r.bombs.filter((b) => b.tick <= f.tick + 6 * T).map((b) => `${b.type}@${rt(b.tick)}`).filter((x) => /PLANT|DEFUS|EXPL/.test(x)); if (bp.length) console.log("bomba:", bp.join(" "));
    const A = f.tick - 5 * T, B = e.endTick + 4.5 * T;
    for (let t = A; t <= B; t += (t >= f.tick - 0.5 * T && t < e.endTick + 1 * T ? 0.5 : 1.5) * T) {
      let k = r.frames.findIndex((fr) => fr.tick >= t); if (k < 0) continue;
      const me = r.index[k].get(id); if (!me) continue; if (!me.isAlive) { console.log(`${rt(r.frames[k].tick)} MARTWY`); break; }
      const all = [...r.index[k].values()] as P[], en = all.filter((p) => p.team !== team && p.isAlive).sort((a, b) => dist(a, me) - dist(b, me)), fr = all.filter((p) => p.team === team && p.isAlive && p.steamId !== id).sort((a, b) => dist(a, me) - dist(b, me));
      const seenBy = (p: P) => (p.spottedBy ?? []).filter((s) => r.index[k].get(s)?.team !== p.team).map(nm);
      const v = (o: P) => { const dx = o.x - me.x, dy = o.y - me.y, l = Math.hypot(dx, dy) || 1; return Math.round((me.velX * dx + me.velY * dy) / l); };
      console.log(`${rt(r.frames[k].tick).padStart(5)} ${me.weapon.replace("weapon_", "")} hp${me.health} ${m.place(me)} v${Math.round(sp(me)/4)} ${ruch(me)}${Math.abs(me.velZ/4) > 60 ? ` vz${Math.round(me.velZ/4)}` : ""} widziany:[${seenBy(me)}] | ${fr.length + 1}v${en.length} wrogowie: ${en.slice(0, 2).map((o) => `${nm(o.steamId)} ${m.place(o)} ${Math.round(dist(o, me))}u dz${Math.round(o.z - me.z)} ku${Math.round(v(o)/4)} ${ruch(o)} wid:[${seenBy(o)}]`).join("; ")} | mate: ${fr.slice(0, 2).map((o) => `${nm(o.steamId)} ${m.place(o)} ${Math.round(dist(o, me))}u ${ruch(o)}`).join("; ")}`);
    }
    const ev: [number, string][] = [];
    for (const d of r.allDmg) if (d.tick >= A && d.tick <= B) ev.push([d.tick, `DMG ${nm(d.attackerSteamId)}→${nm(d.victimSteamId)} ${d.weapon} -${d.dmgHealth} (hp${d.healthAfter})`]);
    for (const x of r.kills) if (x.tick >= A && x.tick <= B) ev.push([x.tick, `KILL ${nm(x.attackerSteamId)}→${nm(x.victimSteamId)} ${x.weapon}`]);
    for (const g of r.nades) if (g.tick >= A && g.tick <= B && Math.hypot(g.landPosX - r.index[k0].get(id)!.x, g.landPosY - r.index[k0].get(id)!.y) < 1500) ev.push([g.tick, `${g.grenadeType} ${nm(g.throwerSteamId)}`]);
    const my = r.shots.filter((s) => s.tick >= A && s.tick <= B); const by = new Map<string, any[]>(); for (const s of my) { const kk = s.steamId + s.weapon; by.set(kk, [...(by.get(kk) ?? []), s]); }
    for (const l of by.values()) { let st = 0; for (let j = 1; j <= l.length; j++) if (j === l.length || l[j].tick - l[j - 1].tick > T) { ev.push([l[st].tick, `STRZAŁ ${nm(l[st].steamId)}(${r.teamOf.get(l[st].steamId)}) ${l[st].weapon.replace("weapon_", "")}x${j - st}`]); st = j; } }
    console.log("  zdarzenia:", ev.sort((a, b) => a[0] - b[0]).map(([t, s]) => `${rt(t)} ${s}`).join(" · "));
  });
  await prisma.$disconnect();
})();
const cache = new Map<any, any>(); function detectCached(m: any) { if (!cache.has(m)) cache.set(m, detect(m)); return cache.get(m) as ReturnType<typeof detect>; }

function ruch(p: P) { const s = sp(p) / 4, m = maxS(p.weapon); return s > m * 0.55 ? "BIEGNIE" : s > m * 0.4 ? "chód" : s > 15 ? "wolno" : "stoi"; }
function share(r: any, e: any) { let n = 0, t = 0; for (let k = e.s; k <= e.e; k++) { const p = r.index[k]?.get(e.id); if (!p) continue; t++; if (sp(p) / 4 > maxS(p.weapon) * 0.55) n++; } return `${n}/${t} klatek`; }
