/**
 * Which lineups of the base anybody may see, and from whose throws. Two matches
 * of one team repeat that team's own play, and showing it (with a setpos) would
 * hand it to their rivals. So a lineup is common knowledge only when it was
 * thrown in a pro demo, or in two demos whose throwing sides have nobody in
 * common: no player of the five (thrower or not), no uploader, no team.
 * Pure, `npm run test:lineups`.
 */
import { groupCentre, typicalThrow } from "@/lib/analysis/lineups";
import type { GrenadeKind, Point3, ThrowTechnique } from "@/lib/analysis/utility";
import type { Way } from "./view";

/** One demo a lineup was thrown in; the same demo uploaded twice is one of these. */
export interface LineupDemo {
  pro: boolean;
  /** Everybody behind it: uploader accounts, the throwers' whole sides, and the teams of both. */
  parties: ReadonlySet<string>;
}

const strangers = (a: LineupDemo, b: LineupDemo) => a.parties.size > 0 && b.parties.size > 0 && ![...a.parties].some((p) => b.parties.has(p));

/**
 * The demos that make a lineup common knowledge: the pro ones, else those with
 * another demo of complete strangers. Empty = private. Where to stand and look
 * is shown from these throws only.
 */
export function commonDemos<T extends LineupDemo>(demos: readonly T[]): T[] {
  const pros = demos.filter((d) => d.pro);
  return pros.length > 0 ? pros : demos.filter((a) => demos.some((b) => strangers(a, b)));
}

/**
 * Everybody on the throwers' sides of one match. Five friends without a Team
 * here are seen only this way, whoever of them threw or uploaded. A thrower
 * missing from the scoreboard could be on either side: then everybody counts.
 */
export function throwingSide(throwers: readonly string[], players: ReadonlyArray<{ steamId: string; team: string }>): string[] {
  const team = new Map(players.map((p) => [p.steamId, p.team]));
  const sides = new Set(throwers.map((id) => team.get(id)));
  return [...new Set([...throwers, ...players.filter((p) => sides.has(undefined) || sides.has(p.team)).map((p) => p.steamId)])];
}

/** A stored throw with all a setpos needs. */
export interface AimedThrow extends Point3 {
  pitch: number;
  yaw: number;
  speed: number | null;
  land: Point3;
}

/** A group the way these throws show it: the real one nearest to their middle. Never another account's position. */
export function wayOf(g: { id: string; type: string; technique: string }, throws: readonly AimedThrow[], placeOf: (p: Point3) => string | null): Way {
  const centre = groupCentre(throws);
  const { x, y, z, pitch, yaw, speed } = typicalThrow(throws, centre);
  return {
    key: g.id,
    type: g.type as GrenadeKind,
    technique: g.technique as ThrowTechnique,
    x,
    y,
    z,
    pitch,
    yaw,
    speed,
    land: centre.land,
    landPlace: placeOf(centre.land),
    throwPlace: placeOf({ x, y, z }),
  };
}

export interface PartyTeam {
  id: string;
  userIds: readonly string[];
  steamIds: readonly string[];
}

/** Names everybody the accounts and players of a demo stand for: one person's account and SteamID, and their teams. */
export function partiesOf(
  who: { userIds: readonly string[]; steamIds: readonly string[] },
  accounts: ReadonlyArray<{ id: string; steamId: string | null }>,
  teams: readonly PartyTeam[]
): Set<string> {
  const users = new Set(who.userIds);
  const steams = new Set(who.steamIds);
  for (const a of accounts) {
    if (!a.steamId) continue;
    if (users.has(a.id)) steams.add(a.steamId);
    else if (steams.has(a.steamId)) users.add(a.id);
  }
  const out = new Set([...[...users].map((id) => `user:${id}`), ...[...steams].map((id) => `steam:${id}`)]);
  for (const t of teams) if (t.userIds.some((id) => users.has(id)) || t.steamIds.some((id) => steams.has(id))) out.add(`team:${t.id}`);
  return out;
}
