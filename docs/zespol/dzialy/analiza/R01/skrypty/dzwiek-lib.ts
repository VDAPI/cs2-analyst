/* eslint-disable */
// @ts-nocheck
/** Odtworzenie pętli noise/jump z aim.ts:838-926 + cechy każdego epizodu. Tylko SELECT. */
import { PrismaClient } from "/home/user/cs2-analyst/node_modules/@prisma/client";
import { decodeRoundTicks } from "../../cs2-analyst/src/lib/replay/round-ticks";
import { normalizeWeapon, WEAPON_MAX_SPEED } from "../../cs2-analyst/src/lib/analysis/movement";
import { placeLookup } from "../../cs2-analyst/src/lib/analysis/places";

export const T = 64;
export const prisma = new PrismaClient();
export type P = { steamId: string; name: string; team: "CT" | "T"; x: number; y: number; z: number; velX: number; velY: number; velZ: number; yaw: number; pitch: number; health: number; isAlive: boolean; weapon: string; spottedBy?: string[]; flashDuration: number };
export const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
export const sp = (p: P) => Math.hypot(p.velX, p.velY);
export const maxS = (w: string) => { const g = normalizeWeapon(w); return g ? WEAPON_MAX_SPEED[g] : 250; };
export type Dmg = { tick: number; attackerSteamId: string | null; victimSteamId: string; weapon: string; dmgHealth: number; healthAfter: number };
export interface R { number: number; startTick: number; endTick: number; winner: string; frames: { tick: number; players: P[] }[]; index: Map<string, P>[]; dmg: Dmg[]; allDmg: Dmg[]; kills: any[]; nades: any[]; shots: any[]; bombs: any[]; teamOf: Map<string, "CT" | "T"> }
export interface M { id: string; map: string; src: string; pro: boolean; pr: number; rounds: R[]; place: (p: any) => string | null; names: Map<string, string> }

export async function loadMatches(only?: string): Promise<M[]> {
  const mm: any[] = await prisma.$queryRawUnsafe("select * from mm order by id");
  const out: M[] = [];
  for (const m of mm) {
    if (only && !m.id.startsWith(only)) continue;
    const rounds = await prisma.round.findMany({ where: { matchId: m.id }, orderBy: { number: "asc" }, include: { ticks: true, damages: true, kills: { orderBy: { tick: "asc" } }, grenades: { orderBy: { tick: "asc" } }, shots: { orderBy: { tick: "asc" } }, bombs: { orderBy: { tick: "asc" } } } as any }) as any[];
    const cells = await prisma.mapPlaceCell.findMany({ where: { map: m.map } });
    const names = new Map<string, string>();
    const rs: R[] = rounds.map((r) => {
      const frames = r.ticks ? (decodeRoundTicks({ ...r.ticks, data: new Uint8Array(r.ticks.data) }) as any[]) : [];
      const teamOf = new Map<string, "CT" | "T">();
      for (const f of frames) for (const p of f.players) { if (!teamOf.has(p.steamId)) teamOf.set(p.steamId, p.team); names.set(p.steamId, p.name); }
      const allDmg = [...r.damages].sort((a: any, b: any) => a.tick - b.tick);
      return { number: r.number, startTick: r.startTick, endTick: r.endTick, winner: r.winner, frames, index: frames.map((f) => new Map(f.players.map((p: P) => [p.steamId, p]))) as any,
        allDmg, dmg: allDmg.filter((d: any) => d.attackerSteamId && teamOf.get(d.attackerSteamId) && teamOf.get(d.victimSteamId) && teamOf.get(d.attackerSteamId) !== teamOf.get(d.victimSteamId)),
        kills: r.kills, nades: r.grenades, shots: r.shots, bombs: r.bombs, teamOf };
    });
    out.push({ id: m.id, map: m.map, src: m.src, pro: m.src === "pro", pr: Number(m.pr), rounds: rs, place: placeLookup(cells as any), names });
  }
  return out;
}

export interface Ep { type: "noise" | "jump"; m: M; r: R; id: string; s: number; e: number; from: number; knownK: number; knew: boolean; costly: boolean; enemy: string; endTick: number; value: number }

export function teamKnew(r: R, i: number, team: string, target: string, sec = 5): boolean {
  const from = r.frames[i].tick - sec * T;
  for (let k = i; k >= 0 && r.frames[k].tick >= from; k--) {
    const t = r.index[k].get(target);
    if (!t?.spottedBy) continue;
    for (const id of t.spottedBy) if (r.index[k].get(id)?.team === team) return true;
  }
  return false;
}
const anyIn = (l: number[] | undefined, a: number, b: number) => !!l && l.some((t) => t >= a && t <= b);

/** Wierna kopia detektora (bez limitu 40). */
export function detect(m: M, div = 1): Ep[] {
  const out: Ep[] = [];
  for (const r of m.rounds) {
    const taken = new Map<string, number[]>(), fight = new Map<string, number[]>();
    for (const d of r.dmg) {
      taken.set(d.victimSteamId, [...(taken.get(d.victimSteamId) ?? []), d.tick]);
      for (const id of [d.attackerSteamId!, d.victimSteamId]) fight.set(id, [...(fight.get(id) ?? []), d.tick]);
    }
    for (const id of r.teamOf.keys()) {
      let s = -1, en = "", kn = -1;
      const flush = (e: number) => {
        if (s === -1) return;
        const st = r.frames[s].tick, et = r.frames[e].tick;
        if (et - st >= 0.25 * T) {
          const kt = kn !== -1 && kn <= e ? r.frames[kn].tick : null;
          const knew = kt != null && et - kt >= 0.25 * T;
          const costly = anyIn(taken.get(id), st, et + 4 * T);
          if (knew || costly) { const from = costly ? st : kt!; out.push({ type: "noise", m, r, id, s, e, from, knownK: kn, knew, costly, enemy: en, endTick: et, value: Math.round((et - from) / T * 10) / 10 }); }
        }
        s = -1; kn = -1;
      };
      for (let k = 0; k < r.frames.length; k++) {
        const me = r.index[k].get(id), tick = r.frames[k].tick;
        let near: P | null = null, nd = Infinity;
        if (me?.isAlive) for (const o of r.index[k].values()) if (o.team !== me.team && o.isAlive) { const d = dist(me, o); if (d <= 1100 && d < nd) { near = o; nd = d; } }
        const noisy = !!me && me.isAlive && !!near && sp(me) / div > maxS(me.weapon) * 0.55 && !anyIn(fight.get(id), tick - 2 * T, tick);
        if (noisy) { if (s === -1) { s = k; en = near!.steamId; } if (kn === -1 && teamKnew(r, k, me!.team, en)) kn = k; } else flush(Math.max(0, k - 1));
        const prev = k > 0 ? r.index[k - 1].get(id) : undefined;
        if (me?.isAlive && prev?.isAlive && me.velZ / div >= 200 && Math.abs(prev.velZ) / div <= 30 && near) {
          const knew = teamKnew(r, k, me.team, near.steamId), costly = anyIn(taken.get(id), tick, tick + 4 * T);
          if (knew || costly) out.push({ type: "jump", m, r, id, s: k, e: k, from: tick, knownK: k, knew, costly, enemy: near.steamId, endTick: tick, value: Math.round(nd) });
        }
      }
      flush(r.frames.length - 1);
    }
  }
  return out;
}
