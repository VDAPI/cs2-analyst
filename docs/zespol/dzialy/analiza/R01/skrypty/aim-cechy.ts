/* eslint-disable */
// @ts-nocheck
import { load, at, sp, d3, seesI, aimError, normalizeWeapon, WEAPON_MAX_SPEED, type Rd, type P } from "./aim-lib";
import { MAG_SIZE } from "@/lib/analysis/aim";
export const gunD = (d: any) => normalizeWeapon(d.weapon) != null;
export const blindLeft = (r: Rd, i: number, id: string) => { const cur = r.frames[i].m.get(id)?.flashDuration ?? 0; if (cur <= 0) return 0; let k = i; while (k > 0 && Math.abs((r.frames[k - 1].m.get(id)?.flashDuration ?? 0) - cur) < 0.02) k--; return cur - (r.frames[i].tick - r.frames[k].tick) / 64; };
/** Droga pozioma gracza (u) w ostatnich n klatkach. */
export const path = (r: Rd, i: number, id: string, n: number) => { let s = 0; for (let k = Math.max(1, i - n + 1); k <= i; k++) { const a = r.frames[k].m.get(id), b = r.frames[k - 1].m.get(id); if (a && b) s += Math.hypot(a.x - b.x, a.y - b.y); } return s; };
export function feat(r: Rd, f: any) {
  const t = f.tick, i = at(r, t), H = f.steamId, E = f.targetSteamId as string, m = r.frames[i].m, h = m.get(H)!, e = m.get(E);
  const team = h.team, side = (id: string) => m.get(id)?.team;
  const g = normalizeWeapon(h.weapon), max = g ? WEAPON_MAX_SPEED[g] : 250;
  const v = Math.max(sp(h), sp(r.frames[at(r, t - 16)].m.get(H)));
  const death = r.kills.find((k: any) => k.victimSteamId === H && k.tick >= t - 8 && k.tick <= t + 64 * 6);
  const killer = death?.attackerSteamId;
  const traded = death ? r.kills.some((k: any) => k.victimSteamId === killer && k.tick > death.tick && k.tick <= death.tick + 3 * 64 && k.attackerSteamId !== H) : false;
  const other = r.dmg.some((d: any) => gunD(d) && d.tick >= t - 128 && d.tick <= t + 16 && ((d.attackerSteamId === H && d.victimSteamId !== E && side(d.victimSteamId) !== team) || (d.victimSteamId === H && d.attackerSteamId !== E && side(d.attackerSteamId) !== team)));
  const aimOther = [...m.values()].some((p) => p.isAlive && p.team !== team && p.steamId !== E && seesI(r, i, H, p.steamId) && aimError(h, p).total <= 10);
  let known: number | null = null; for (let k = i - 1; k >= 0 && r.frames[k].tick >= t - 320; k--) { if (r.frames[k].m.get(E)?.spottedBy?.some((s) => r.frames[k].m.get(s)?.team === team) && r.frames[k].tick < t - 32) { known = (t - r.frames[k].tick) / 64; break; } }
  const killedMate = r.kills.some((k: any) => k.attackerSteamId === E && side(k.victimSteamId) === team && k.tick < t && k.tick >= t - 320);
  return { i, h, e, v, max, vShare: v / max, pH: path(r, i, H, 8) * 2, pE: E ? path(r, i, E, 8) * 2 : 0, eBlind: E ? blindLeft(r, i, E) : 0, hBlind: blindLeft(r, i, H), death, traded, other, aimOther, known, killedMate, dist: e ? d3(h, e) : 0,
    alone: [...m.values()].filter((p) => p.isAlive && p.team === team).length === 1, plant: r.bombs.some((b: any) => /PLANT/.test(b.type) && !/BEGIN|START/.test(b.type) && b.tick <= t) };
}
/** Koniec rundy: tick ostatniego zabójstwa, po którym jedna strona nie żyje. */
export function wiped(r: Rd, tick: number) { const m = r.frames[Math.min(r.frames.length - 1, 20)]?.m; if (!m) return false; for (const tm of ["CT", "T"]) { const ids = [...m.values()].filter((p) => p.team === tm).map((p) => p.steamId); if (ids.length && ids.every((id) => r.kills.some((k: any) => k.victimSteamId === id && k.tick <= tick))) return true; } return false; }
