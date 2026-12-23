/**
 * Client loader for one round of 2D replay data (frames, kills, utility,
 * bomb), shared by the replay viewer and the 2D clips on finding cards.
 */
import type { ReplayBombEvent, ReplayGrenadeEvent, RoundData } from "./types";

export type { RoundData };

interface GrenadeJson {
  id: string;
  tick: number;
  /** Added with the parser's throw fix; absent in older answers. */
  throwTick?: number | null;
  type: string;
  landPos: { x: number; y: number; z: number };
  throwPos: { x: number; y: number; z: number };
  duration: number | null;
  throwerSteamId: string;
  throwerName: string;
}

interface BombJson {
  tick: number;
  type: string;
  x: number;
  y: number;
  z: number;
  site: string | null;
}

export async function fetchRoundData(
  matchId: string,
  round: number,
  /** `share`: a public link's token, for viewers who don't own the match (S16). */
  opts: { interval?: number; from?: number; to?: number; signal?: AbortSignal; share?: string | null } = {}
): Promise<RoundData> {
  const q = new URLSearchParams({ round: String(round), interval: String(opts.interval ?? 32) });
  if (opts.from != null) q.set("from", String(Math.round(opts.from)));
  if (opts.to != null) q.set("to", String(Math.round(opts.to)));
  const { signal } = opts;
  const rq = new URLSearchParams({ round: String(round) });
  if (opts.share) {
    q.set("share", opts.share);
    rq.set("share", opts.share);
  }

  const [ticksRes, killsRes, grenadesRes, bombsRes] = await Promise.all([
    fetch(`/api/matches/${matchId}/ticks?${q}`, { signal }),
    fetch(`/api/matches/${matchId}/kills?${rq}`, { signal }),
    fetch(`/api/matches/${matchId}/grenades?${rq}`, { signal }),
    fetch(`/api/matches/${matchId}/bombs?${rq}`, { signal }),
  ]);
  if (!ticksRes.ok) throw new Error("Failed to load tick data");

  const ticksData = await ticksRes.json();
  const killsData = killsRes.ok ? await killsRes.json() : { kills: [] };
  const grenadesData = grenadesRes.ok ? await grenadesRes.json() : { grenades: [] };
  const bombsData = bombsRes.ok ? await bombsRes.json() : { bombs: [] };

  return {
    frames: ticksData.ticks ?? [],
    kills: killsData.kills ?? [],
    grenadeEvents: ((grenadesData.grenades ?? []) as GrenadeJson[]).map((g) => ({
      id: g.id,
      tick: g.tick,
      throwTick: g.throwTick ?? null,
      type: g.type as ReplayGrenadeEvent["type"],
      landX: g.landPos.x,
      landY: g.landPos.y,
      landZ: g.landPos.z,
      throwX: g.throwPos.x,
      throwY: g.throwPos.y,
      throwZ: g.throwPos.z,
      duration: g.duration,
      throwerSteamId: g.throwerSteamId,
      throwerName: g.throwerName,
    })),
    bombEvents: ((bombsData.bombs ?? []) as BombJson[]).map((b) => ({
      tick: b.tick,
      type: b.type as ReplayBombEvent["type"],
      x: b.x,
      y: b.y,
      z: b.z,
      site: b.site,
    })),
    startTick: ticksData.startTick,
    endTick: ticksData.endTick,
    freezeEnd: ticksData.freezeEnd ?? undefined,
    sites: ticksData.sites ?? undefined,
  };
}
