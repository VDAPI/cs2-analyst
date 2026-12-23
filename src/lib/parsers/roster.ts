/**
 * Who played in the match and for which team. Pure.
 */
import { otherSide, type Side } from "@/lib/utils/sideSplit";

export interface RosterInfo {
  name: string;
  steamid: string;
  /** 2 = T, 3 = CT: the side the player finished on; 0 / 1 = left or spectating. */
  team_number: number;
}

const sideOf = (teamNum: number | undefined): Side | null => (teamNum === 3 ? "CT" : teamNum === 2 ? "T" : null);

/**
 * steamId → name and team (named after the side it finished on).
 *
 * `active` holds everyone seen alive in play; coaches and spectators are in
 * the demo's player list too, but never there. Null when the ticks couldn't
 * be read: then everybody counts. Someone the demo lists without a side (left
 * before the end) gets the team of the players they last played with.
 */
export function resolveRoster(
  info: RosterInfo[],
  active: Set<string> | null,
  liveTeamsByRound: Map<number, Map<string, number>>
): Map<string, { name: string; team: Side }> {
  const listed = new Map(info.filter((p) => p.steamid).map((p) => [p.steamid, sideOf(p.team_number)]));
  const roundsDesc = [...liveTeamsByRound.keys()].sort((a, b) => b - a);

  const inferTeam = (id: string): Side => {
    for (const n of roundsDesc) {
      const live = liveTeamsByRound.get(n)!;
      const own = sideOf(live.get(id));
      if (!own) continue;
      let votesCT = 0;
      for (const [other, teamNum] of live) {
        const finalSide = listed.get(other);
        const side = sideOf(teamNum);
        if (!finalSide || !side) continue;
        const team = side === own ? finalSide : otherSide(finalSide);
        votesCT += team === "CT" ? 1 : -1;
      }
      if (votesCT !== 0) return votesCT > 0 ? "CT" : "T";
    }
    return "CT";
  };

  const out = new Map<string, { name: string; team: Side }>();
  for (const p of info) {
    if (!p.steamid || (active && active.size > 0 && !active.has(p.steamid))) continue;
    out.set(p.steamid, { name: p.name, team: listed.get(p.steamid) ?? inferTeam(p.steamid) });
  }
  return out;
}
