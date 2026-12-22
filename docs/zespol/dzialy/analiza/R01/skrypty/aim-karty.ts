/* eslint-disable */
// @ts-nocheck
// Karta faktów na próbkę: aim-karty.ts <typ> <n na grupę> <seed>
import { load, at, sp, d3, seesI, aimError, normalizeWeapon, sample, prisma } from "./aim-lib";
const [type, nS, seedS] = process.argv.slice(2);
async function main() {
  const { fs, rOf } = await load();
  const all = fs.filter((f) => f.type === type);
  const pick = [...sample(all.filter((f) => rOf(f).src === "pro"), +nS, +seedS), ...sample(all.filter((f) => rOf(f).src !== "pro"), +nS, +seedS)];
  let c = 0;
  for (const f of pick) {
    const r = rOf(f), H = f.steamId, E = f.targetSteamId ?? "", t0 = f.tick, i0 = at(r, t0);
    const fr = r.frames[i0].m, h = fr.get(H)!, e = fr.get(E);
    const nm = (s: string) => (s === H ? "HERO" : s === E ? "ENEMY" : fr.get(s)?.team === h.team ? "mate" : "enemy2") ;
    const rel = (t: number) => ((t - t0) / 64).toFixed(2);
    const alive = (tm: string) => [...fr.values()].filter((p) => p.isAlive && p.team === tm).length;
    const et = h.team === "CT" ? "T" : "CT";
    const mates = [...fr.values()].filter((p) => p.isAlive && p.team === h.team && p.steamId !== H).map((p) => d3(h, p)).sort((a, b) => a - b).slice(0, 3).map((x) => Math.round(x));
    const plant = r.bombs.find((b) => /PLANT/i.test(String(b.type ?? b.eventType)) && !/BEGIN|START/i.test(String(b.type ?? b.eventType)) && b.tick <= t0);
    console.log(`\n#${++c} ${f.id} ${r.src} ${r.map} r${r.number} t=${f.roundTime}s ${h.team} ${alive(h.team)}v${alive(et)}${plant ? " PLANTED" : ""} | ${f.severity} | ${f.detail} | val ${JSON.stringify((f.values as any)[0]?.value)}`);
    console.log(`  H ${h.weapon} hp${h.health} fl${h.flashDuration.toFixed(1)}${e ? ` | E ${e.weapon} hp${e.health} fl${e.flashDuration.toFixed(1)} dist ${Math.round(d3(h, e))} dz ${Math.round(e.z - h.z)}` : ""} | mates ${mates.join(",")}`);
    if (e) {
      const row: string[] = [];
      for (let k = -24; k <= 24; k += type === "reload" ? 6 : 4) {
        const i = i0 + k; const m = r.frames[i]?.m; const a = m?.get(H), b = m?.get(E); if (!a || !b) continue;
        row.push(`${(k / 16).toFixed(2)}:${a.isAlive ? Math.round(sp(a)) : "X"}/${b.isAlive ? Math.round(sp(b)) : "X"} ${Math.round(aimError(a, b).total)}°/${Math.round(aimError(b, a).total)}°${seesI(r, i, H, E) ? "h" : ""}${seesI(r, i, E, H) ? "e" : ""}`);
      }
      console.log("  v|kat H/E: " + row.join(" | "));
      const i5 = r.frames.slice(Math.max(0, i0 - 160), i0);
      let ks: number | null = null; for (let k = i5.length - 1; k >= 0; k--) { const b = i5[k].m.get(E); if (b?.spottedBy?.some((s) => i5[k].m.get(s)?.team === h.team)) { ks = (t0 - i5[k].tick) / 64; break; } }
      console.log(`  team widział E ostatnio: ${ks == null ? ">10s" : ks.toFixed(1) + "s"}; widzi H: ${[...fr.values()].filter((p) => p.team === et && h.spottedBy?.includes(p.steamId)).length} wrogów; H widzi: ${[...fr.values()].filter((p) => p.team === et && p.isAlive && p.spottedBy?.includes(H)).map((p) => nm(p.steamId) + "@" + Math.round(aimError(h, p).total) + "°").join(",")}`);
    }
    const win = (t: number, a: number, b: number) => t >= t0 + a * 64 && t <= t0 + b * 64;
    const sh = r.shots.filter((s: any) => win(s.tick, -3, 3) && normalizeWeapon(s.weapon));
    const S = (id: string) => sh.filter((s: any) => s.steamId === id).map((s: any) => rel(s.tick)).slice(0, 10).join(",");
    console.log(`  strzały H: ${S(H)} | E: ${S(E)}`);
    console.log(`  dmg: ${r.dmg.filter((d: any) => win(d.tick, -4, 4) && (d.attackerSteamId === H || d.victimSteamId === H || d.victimSteamId === E)).map((d: any) => `${rel(d.tick)} ${nm(d.attackerSteamId ?? "")}>${nm(d.victimSteamId)} ${d.weapon} ${d.dmgHealth}`).slice(0, 12).join("; ")}`);
    console.log(`  kille: ${r.kills.filter((k: any) => win(k.tick, -6, 7)).map((k: any) => `${rel(k.tick)} ${nm(k.attackerSteamId)}>${nm(k.victimSteamId)}${k.throughSmoke ? "(smoke)" : ""}${k.wallbang ? "(wb)" : ""}`).join("; ")}`);
    const nd = r.nades.filter((g: any) => (g.grenadeType === "FLASH" && win(g.tick, -5, 2)) || (g.grenadeType === "SMOKE" && g.tick <= t0 && g.tick >= t0 - 20 * 64)).map((g: any) => `${g.grenadeType} ${rel(g.tick)} ${nm(g.throwerSteamId)} ${Math.round(Math.hypot(g.landPosX - h.x, g.landPosY - h.y))}u bl${g.playersFlashed}`);
    console.log(`  granaty: ${nd.join("; ")}`);
    if (type === "reload") console.log("  reload: " + JSON.stringify(r.reloads.filter((x: any) => x.steamId === H && win(x.tick, -4, 4)).map((x: any) => [rel(x.tick), x.weapon, x.clip])));
  }
  await prisma.$disconnect();
}
main();
