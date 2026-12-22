/* eslint-disable */
// @ts-nocheck
import { load, db, frameAt } from "./strzelanie-dane";
(async () => { const ms = await load(); for (const pro of [true, false]) { let n = 0, dead = 0, contact = 0, na = 0, noBrake = 0, nl = 0, nade = 0, nm = 0; for (const m of ms.filter(m => m.pro === pro)) for (const f of m.findings) { const r = m.R.get(f.roundNumber); const mine = r.shots.filter((s: any) => s.steamId === f.steamId && s.gun); const k = mine.findIndex((s: any) => s.tick === f.tick);
 if (f.type === "spray") { n++; const b4 = mine[k + 3].tick; if (r.kills.some((x: any) => x.attackerSteamId === f.steamId && x.tick >= f.tick && x.tick <= b4)) dead++; }
 if (f.type === "air_shot") { na++; const c = r.damages.some((d: any) => (d.attackerSteamId === f.steamId || d.victimSteamId === f.steamId) && Math.abs(d.tick - f.tick) <= 128); if (!c) contact++; }
 if (f.type === "late_strafe") { nl++; const i = frameAt(r, f.tick); let mx = 0; for (let j = Math.max(1, i - 15); j <= i; j++) { const a = r.idx[j].get(f.steamId), b = r.idx[j - 1].get(f.steamId); if (a && b) mx = Math.max(mx, Math.hypot(a.velX, a.velY) / 4); } const run = f.values[0].ref / .34 * .6; if (mx < run) noBrake++; }
 if (f.type === "moving_shot" || f.type === "late_strafe") { nm++; const t = r.damages.find((d: any) => d.victimSteamId === f.steamId && d.tick >= f.tick - 128 && d.attackerSteamId === f.targetSteamId); const gave = r.damages.some((d: any) => d.attackerSteamId === f.steamId && d.tick >= f.tick && d.tick <= f.tick + 96); if (t && /inferno|molotov|hegrenade|smoke|flash/.test(t.weapon) && !gave) nade++; } }
 console.log(pro ? "pro" : "pub", "spray", n, "wróg martwy przed 4. kulą", dead, "| air_shot", na, "bez obrażeń ±2 s", contact, "| late_strafe", nl, "nigdy nie biegł (max<60%) w 1 s", noBrake, "| moving+late", nm, "pojedynek tylko z granatu", nade); }
 await db.$disconnect(); })();
