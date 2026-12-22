/* eslint-disable */
// @ts-nocheck
import { load, prisma, at, normalizeWeapon, aimError, d3, seesI, TYPES } from "./aim-lib";
import { feat, wiped, gunD, path } from "./aim-cechy";
import { MAG_SIZE } from "@/lib/analysis/aim";
import { readFileSync, existsSync } from "node:fs";
type V = "prawdziwy" | "watpliwy" | "falszywy";
const verd: Record<string, V> = existsSync("/home/user/audit/skrypty/aim-werdykty.json") ? JSON.parse(readFileSync("/home/user/audit/skrypty/aim-werdykty.json", "utf8")) : {};
const hold: Record<string, V> = existsSync("/home/user/audit/skrypty/aim-werdykty-kontrola.json") ? JSON.parse(readFileSync("/home/user/audit/skrypty/aim-werdykty-kontrola.json", "utf8")) : {};
(async () => { const { fs, rOf, pr } = await load();
  const rows = fs.map((f) => { const r = rOf(f), x = feat(r, f), t = f.tick, H = f.steamId, val = (f.values as any)[0]?.value ?? -1;
    let A = true, B = true;
    const gunHit = r.dmg.some((d: any) => gunD(d) && d.victimSteamId === H && d.tick >= t && d.tick <= t + 160) || r.kills.some((k: any) => k.victimSteamId === H && k.tick >= t && k.tick <= t + 160);
    if (f.type === "dry_peek") { A = x.vShare >= 0.5; 
      // chwila kontaktu = najwcześniejsze: gra oznaczyła widoczność w dowolną stronę albo wróg strzelił
      let c = x.i; for (let k = x.i; k >= Math.max(0, x.i - 8); k--) if (seesI(r, k, f.targetSteamId!, H)) c = k;
      const s = r.shots.find((s: any) => s.steamId === f.targetSteamId && s.tick >= t - 32 && s.tick <= t); if (s) c = Math.min(c, at(r, s.tick));
      const h = path(r, c, H, 8) * 2, e = path(r, c, f.targetSteamId!, 8) * 2;
      const refrag = r.kills.some((k: any) => k.attackerSteamId === f.targetSteamId && k.tick >= t - 96 && k.tick <= t);
      B = h >= 60 && e <= 0.5 * h && x.eBlind <= 0.3 && !x.traded && !refrag && !x.alone; }
    if (f.type === "crosshair") { B = f.costly && !x.other && !x.aimOther && x.eBlind <= 0.3 && (x.known != null || x.killedMate || x.pH > x.pE); }
    if (f.type === "overflick") { B = val >= 8; }
    if (f.type === "reaction") { const err = x.e ? aimError(x.h, x.e).total : 0; B = val >= 600 && (err > 4 || val >= 800); }
    if (f.type === "reload") { const g = normalizeWeapon(x.h.weapon); const mag = g ? MAG_SIZE[g] ?? 30 : 30; A = !wiped(r, t) && !(f.costly && !gunHit); B = A && gunHit && val >= 0.3 * mag; }
    const C = B && f.type !== "overflick" && f.type !== "reaction";
    return { id: f.id, type: f.type, g: r.src === "pro" ? "pro" : "pub", now: true, A, B, C } as any; });
  const pm = (n: number, g: "pro" | "pub") => ((n / pr[g]) * 24).toFixed(2);
  for (const ty of [...TYPES, "RAZEM"]) { const s = rows.filter((x) => ty === "RAZEM" || x.type === ty); console.log("\n" + ty);
    for (const k of ["now", "A", "B", "C"]) { const o = s.filter((x) => x[k]); const p = (g: string) => o.filter((x) => x.g === g).length;
      const cnt = (vv: Record<string, V>, w: V) => `${o.filter((x) => vv[x.id] === w).length}/${s.filter((x) => vv[x.id] === w).length}`;
      console.log(`  ${k}: pub ${pm(p("pub"), "pub")} (n${p("pub")}) pro ${pm(p("pro"), "pro")} (n${p("pro")}) | próba: prawdziwe ${cnt(verd, "prawdziwy")} wątpliwe ${cnt(verd, "watpliwy")} fałszywe ${cnt(verd, "falszywy")}${Object.keys(hold).length && (ty === "dry_peek") ? ` | kontrola: ${cnt(hold, "prawdziwy")} ${cnt(hold, "watpliwy")} ${cnt(hold, "falszywy")}` : ""}`); } }
  if (process.argv.includes("--lista")) for (const x of rows.filter((x) => verd[x.id] ?? hold[x.id])) console.log(x.type, x.id, verd[x.id] ?? "K:" + hold[x.id], "A" + +x.A, "B" + +x.B, "C" + +x.C);
  await prisma.$disconnect(); })();
