/* eslint-disable */
// @ts-nocheck
/** Wspólne wczytanie: findings 4 typów + strzały (z prawdą z gry) + klatki. Tylko SELECT. */
import { PrismaClient } from "@prisma/client"; import { readFileSync } from "node:fs";
import { decodeRoundTicks } from "../../cs2-analyst/src/lib/replay/round-ticks"; import { normalizeWeapon, accurateSpeed, measureCounterStrafe, WEAPON_MAX_SPEED } from "../../cs2-analyst/src/lib/analysis/movement";
export { normalizeWeapon, accurateSpeed, measureCounterStrafe, WEAPON_MAX_SPEED };
export const db = new PrismaClient();
export const TYPES = ["moving_shot", "late_strafe", "air_shot", "spray"];
export async function load() {
  const ms: any[] = await db.$queryRaw`select id,map,src,pr::int pr from mm order by src,map`;
  const out: any[] = [];
  for (const m of ms) {
    const truth = new Map<string, any>(JSON.parse(readFileSync(`/tmp/str/${m.id}.json`, "utf8")).map((x: any) => [`${x.s}:${x.t}`, x]));
    const rounds = await db.round.findMany({ where: { matchId: m.id }, orderBy: { number: "asc" }, include: { ticks: true, shots: { orderBy: { tick: "asc" } }, damages: { orderBy: { tick: "asc" } }, kills: { orderBy: { tick: "asc" } }, grenades: true } as any }) as any[];
    const R = new Map<number, any>();
    for (const r of rounds) { const frames = r.ticks ? decodeRoundTicks({ ...r.ticks, data: new Uint8Array(r.ticks.data) }) : [];
      R.set(r.number, { ...r, ticks: undefined, frames, idx: frames.map((f: any) => new Map(f.players.map((q: any) => [q.steamId, q]))), shots: r.shots.map((s: any) => ({ ...s, gun: normalizeWeapon(s.weapon), speed: Math.hypot(s.velX, s.velY), tr: truth.get(`${s.steamId}:${s.tick}`) })) }); }
    const findings = await db.finding.findMany({ where: { matchId: m.id, type: { in: TYPES } }, orderBy: [{ tick: "asc" }, { id: "asc" }] });
    out.push({ ...m, pro: m.src === "pro", R, findings });
  }
  return out;
}
export const frameAt = (r: any, tick: number) => { let a = -1; for (let i = 0; i < r.frames.length; i++) { if (r.frames[i].tick <= tick) a = i; else break; } return a; };
export const med = (x: number[]) => { const s = [...x].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
export const PR = { pro: 660, pub: 639 };
export const perMatch = (n: number, pro: boolean) => +(n / (pro ? PR.pro : PR.pub) * 24).toFixed(2);
