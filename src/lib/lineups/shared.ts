/**
 * Which lineups of the base anybody may see. Two matches of one team repeat
 * that team's own play, and showing it (with a setpos) would hand it to their
 * rivals. So a lineup is common knowledge only when it was thrown in a pro
 * demo, or in two demos that have nobody in common: neither uploaders nor
 * throwers, directly or through a team. Pure, `npm run test:lineups`.
 */

/** One demo a lineup was thrown in; the same demo uploaded twice is one of these. */
export interface LineupDemo {
  pro: boolean;
  /** Everybody behind it: uploader accounts, throwers, and the teams of both. */
  parties: ReadonlySet<string>;
}

export function isCommonLineup(demos: readonly LineupDemo[]): boolean {
  if (demos.some((d) => d.pro)) return true;
  return demos.some((a, i) => demos.slice(i + 1).some((b) => a.parties.size > 0 && b.parties.size > 0 && ![...a.parties].some((p) => b.parties.has(p))));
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
