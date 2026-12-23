/**
 * Every grenade of a match with its verdict, callouts and price, for the
 * target map (/grenades). Verdicts come from the stored utility analysis
 * (`throwEffects`), names from the zones drawn on /callouts first (the
 * viewer's team before the shared ones), then from the demo's callouts.
 */
import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { byThrow, type ThrowElsewhere, type UtilityEvent } from "@/components/maps/utility-targets";
import { readableOnMap } from "@/lib/analysis/duel-zones-load";
import { getPlaceLookup, getUtilityStats } from "@/lib/analysis/persist-utility";
import { freezeEndTick, ROUND_CLOCK_S, type Point3, type ThrowTechnique, type UtilityFrame, type UtilityMoment, type UtilityThrow } from "@/lib/analysis/utility";
import { asKind, effectKey, isJudged, throwEffects, throwPrice, throwVerdict, type ThrowEffect, type ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { placeUnder } from "@/lib/analysis/utility-place";
import { decodeRoundTicks } from "@/lib/replay/round-ticks";
import { lanesKey, shortPlace } from "@/lib/team/map-lanes";
import { loadMapLanes, positionsTeamId } from "@/lib/team/map-lanes-load";
import { withZones } from "@/lib/team/zones";
import { createSideResolver } from "@/lib/utils/sideSplit";

export interface UtilityTargetsData {
  events: UtilityEvent[];
  /** Throws of the ways repeated here in the viewer's other matches of the map. */
  elsewhere: ThrowElsewhere[];
  /** $ of grenades left at death over the whole match, per player; null when the demo has no inventories. */
  pocket: Record<string, number | null>;
}

export async function loadUtilityTargets(
  prisma: PrismaClient,
  matchId: string,
  opts: { viewerId?: string; round?: number | null }
): Promise<UtilityTargetsData | null> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      map: true,
      tickRate: true,
      players: { select: { steamId: true, name: true, team: true } },
      rounds: {
        orderBy: { number: "asc" },
        select: {
          number: true,
          winner: true,
          ctScore: true,
          tScore: true,
          startTick: true,
          endTick: true,
          ticks: { select: { id: true } },
          grenades: {
            orderBy: { tick: "asc" },
            select: {
              id: true, tick: true, throwerSteamId: true, throwerName: true, grenadeType: true, throwTick: true,
              throwPosX: true, throwPosY: true, throwPosZ: true, landPosX: true, landPosY: true, landPosZ: true,
              damageDealt: true, playersFlashed: true, duration: true,
            },
          },
          kills: {
            where: { weapon: { in: ["hegrenade", "inferno", "molotov", "incgrenade"] } },
            select: { attackerSteamId: true, victimSteamId: true, tick: true, weapon: true },
          },
          bombs: { where: { type: "PLANTED" }, select: { tick: true } },
        },
      },
    },
  });
  if (!match) return null;

  // Only a signed-in viewer may start a recomputation; others read what is stored.
  const [stats, teamId] = await Promise.all([
    opts.viewerId ? getUtilityStats(prisma, matchId) : prisma.utilityStats.findMany({ where: { matchId } }),
    opts.viewerId ? positionsTeamId(prisma, opts.viewerId) : undefined,
  ]);
  const [{ zones }, base, grouped] = await Promise.all([
    loadMapLanes(prisma, match.map, teamId),
    getPlaceLookup(prisma, match.map),
    prisma.lineupGroupThrow.findMany({
      where: { matchId },
      select: { steamId: true, roundNumber: true, detTick: true, groupId: true, group: { select: { type: true, technique: true } } },
    }),
  ]);
  const zoned = placeUnder(match.map, withZones(zones, base, match.map));
  const placeOf = (p: Point3): string | null => {
    const name = zoned(p);
    return name && shortPlace(lanesKey(match.map, teamId), name);
  };
  const wayOf = new Map(
    grouped.map((t) => [
      effectKey(t.steamId, { roundNumber: t.roundNumber, tick: t.detTick, type: t.group.type }),
      { id: t.groupId, technique: t.group.technique as ThrowTechnique },
    ])
  );

  const teamOf = new Map(match.players.map((p) => [p.steamId, p]));
  const sideOf = createSideResolver(match.rounds);
  const throwOf = new Map(
    stats.flatMap((s) =>
      (Array.isArray(s.throws) ? (s.throws as unknown as UtilityThrow[]) : []).map(
        (t) => [effectKey(s.steamId, { roundNumber: t.roundNumber, tick: t.detTick, type: t.type }), t] as const
      )
    )
  );
  const { effects, liveFrom } = await matchEffects(prisma, matchId, {
    tickRate: match.tickRate,
    rounds: match.rounds.map((r) => ({ number: r.number, endTick: r.endTick, ticksId: r.grenades.length > 0 ? r.ticks?.id : undefined })),
    grenades: match.rounds.flatMap((r) => r.grenades.map((g) => ({ ...g, roundNumber: r.number }))),
    utility: stats.map((s) => ({ steamId: s.steamId, moments: Array.isArray(s.moments) ? (s.moments as unknown as UtilityMoment[]) : [] })),
    kills: match.rounds.flatMap((r) =>
      r.kills
        .filter((k) => teamOf.get(k.attackerSteamId)?.team !== teamOf.get(k.victimSteamId)?.team)
        .map((k) => ({ ...k, weapon: k.weapon ?? "", roundNumber: r.number }))
    ),
  });

  const events = match.rounds
    .filter((r) => opts.round == null || r.number === opts.round)
    .flatMap((r): UtilityEvent[] => {
      const live = liveFrom.get(r.number) ?? NaN;
      const plant = Math.min(Infinity, ...r.bombs.map((b) => b.tick));
      return r.grenades.map((g) => {
        const type = asKind(g.grenadeType);
        const key = effectKey(g.throwerSteamId, { roundNumber: r.number, tick: g.tick, type });
        const effect = effects.get(key);
        const thrown = throwOf.get(key);
        const player = teamOf.get(g.throwerSteamId);
        const side = thrown?.side ?? sideOf(player?.team === "T" ? "T" : "CT", r.number);
        const land = { x: g.landPosX, y: g.landPosY, z: g.landPosZ };
        const from = g.throwTick != null ? { x: g.throwPosX, y: g.throwPosY, z: g.throwPosZ } : thrown ? { x: thrown.x, y: thrown.y, z: thrown.z } : null;
        const throwTick = g.throwTick ?? thrown?.throwTick ?? null;
        const left = throwTick != null && throwTick < plant ? Math.round(ROUND_CLOCK_S - (throwTick - live) / match.tickRate) : NaN;
        return {
          id: g.id,
          matchId,
          type,
          round: r.number,
          side,
          steamId: g.throwerSteamId,
          player: player?.name ?? g.throwerName,
          tick: g.tick,
          throwTick,
          clock: left >= 0 ? Math.min(ROUND_CLOCK_S, left) : null,
          land,
          place: placeOf(land),
          from,
          fromPlace: from ? placeOf(from) : null,
          way: wayOf.get(key) ?? null,
          verdict: throwVerdict(effect),
          cost: throwPrice(type, side),
          damage: effect?.damage ?? 0,
          kills: effect?.kills ?? 0,
          flashed: effect?.flashed ?? 0,
          blindSec: effect?.blindSec ?? 0,
          teamHp: effect?.teamHp ?? 0,
          teamBlindSec: effect?.teamBlindSec ?? 0,
        };
      });
    })
    .sort(byThrow);

  return {
    events,
    elsewhere: opts.viewerId && opts.round == null ? await loadElsewhere(prisma, opts.viewerId, match.map, matchId, events) : [],
    // A link to one moment must not tell about the rest of the match.
    pocket: opts.round != null ? {} : Object.fromEntries(stats.map((s) => [s.steamId, s.inventoryData ? s.unusedUtilityValue : null])),
  };
}

interface MatchEffects {
  /** By `effectKey`. */
  effects: Map<string, ThrowEffect>;
  /** Tick each round went live; rounds without replay frames are left out. */
  liveFrom: Map<number, number>;
}

interface EffectsInput extends Omit<Parameters<typeof throwEffects>[0], "rounds"> {
  rounds: Array<{ number: number; endTick: number; ticksId?: string }>;
}

/** Matches whose effects stay in memory. */
const EFFECTS_KEPT = 30;
const effectsCache = new Map<string, MatchEffects>();

/**
 * What every grenade did. Reading the replay frames is most of this screen's
 * time and their answer never changes, so it is kept under a hash of everything
 * it was worked out from.
 */
async function matchEffects(prisma: PrismaClient, matchId: string, input: EffectsInput): Promise<MatchEffects> {
  const key = createHash("sha1").update(JSON.stringify(input)).digest("hex");
  const kept = effectsCache.get(key);
  effectsCache.delete(key);
  const found = kept ?? (await readEffects(prisma, matchId, input));
  effectsCache.set(key, found);
  if (effectsCache.size > EFFECTS_KEPT) effectsCache.delete(effectsCache.keys().next().value!);
  return found;
}

async function readEffects(prisma: PrismaClient, matchId: string, input: EffectsInput): Promise<MatchEffects> {
  const ticks = new Map((await prisma.roundTicks.findMany({ where: { round: { matchId } } })).map((t) => [t.id, t]));
  const rounds = input.rounds.map(({ ticksId, ...r }) => {
    const rec = ticksId && ticks.get(ticksId);
    return { ...r, frames: rec ? (decodeRoundTicks(rec) as UtilityFrame[]) : [] };
  });
  return {
    effects: throwEffects({ ...input, rounds }),
    liveFrom: new Map(rounds.flatMap((r) => (r.frames.length > 0 ? [[r.number, freezeEndTick(r.frames, NaN)] as const] : []))),
  };
}

/** The same ways, thrown by the same players, in the other matches the viewer may open. Reads the verdicts stored with the lineup groups. */
async function loadElsewhere(prisma: PrismaClient, viewerId: string, map: string, matchId: string, events: readonly UtilityEvent[]): Promise<ThrowElsewhere[]> {
  const times = new Map<string, number>();
  for (const e of events) if (e.way && isJudged(e.verdict)) times.set(e.way.id, (times.get(e.way.id) ?? 0) + 1);
  const ways = [...times].flatMap(([id, n]) => (n > 1 ? [id] : []));
  if (ways.length === 0) return [];
  const players = [...new Set(events.map((e) => e.steamId))];
  const rows = await prisma.lineupGroupThrow.findMany({
    where: { groupId: { in: ways }, steamId: { in: players }, matchId: { not: matchId }, verdict: { not: null } },
    select: { groupId: true, matchId: true, steamId: true, roundNumber: true, detTick: true, verdict: true },
  });
  if (rows.length === 0) return [];
  const mayRead = new Set(await readableOnMap(prisma, viewerId, map, [...new Set(rows.map((r) => r.matchId))]));
  // Another upload of this very demo holds the same throws.
  const here = new Set(events.map((e) => `${e.steamId}|${e.round}|${e.tick}`));
  return rows
    .filter((r) => mayRead.has(r.matchId) && !here.has(`${r.steamId}|${r.roundNumber}|${r.detTick}`))
    .map((r) => ({ wayId: r.groupId, matchId: r.matchId, steamId: r.steamId, verdict: r.verdict as ThrowVerdict }));
}
