/**
 * Which player in the user's demos is the user (S16 progress, public
 * profile). Pure, covered by `npm run test:progress`.
 *
 * Order: an explicit pick (?player=), the linked Steam account, the linked
 * FACEIT nickname matched against in-game names, then the player who appears
 * in clearly most of the user's demos (the uploader plays in their own demos).
 *
 * That last step is a guess, good enough for the user's own screens. Anything
 * other people see (public profile, friends) passes `confirmedOnly`, so it never
 * shows a teammate's stats under the account's name. There the linked Steam
 * account is the only answer when there is one, and an in-game name alone proves
 * nothing (anyone can use it): the FACEIT nickname also needs FACEIT's own
 * line-ups to confirm the SteamID, or the player to be in most of the demos.
 */

export interface Appearance {
  steamId: string;
  name: string;
  date: string; // ISO, for picking the latest name
}

export interface Candidate {
  steamId: string;
  name: string;
  matches: number;
}

export type ResolvedHow = "requested" | "steam" | "faceit" | "frequent" | "none";

/** Share of the user's matches the top player must appear in to be picked without a link. */
export const FREQUENT_SHARE = 0.6;
export const MAX_CANDIDATES = 8;

export function playerCandidates(appearances: Appearance[]): Candidate[] {
  const by = new Map<string, { n: number; name: string; date: string }>();
  for (const a of appearances) {
    const cur = by.get(a.steamId);
    if (!cur) by.set(a.steamId, { n: 1, name: a.name, date: a.date });
    else {
      cur.n++;
      if (a.date > cur.date) {
        cur.name = a.name;
        cur.date = a.date;
      }
    }
  }
  return [...by.entries()]
    .map(([steamId, v]) => ({ steamId, name: v.name, matches: v.n }))
    .sort((a, b) => b.matches - a.matches || a.name.localeCompare(b.name));
}

export interface Resolved {
  steamId: string | null;
  how: ResolvedHow;
  candidates: Candidate[];
}

interface ResolveOptions {
  requested?: string | null;
  sessionSteamId?: string | null;
  faceitNickname?: string | null;
  appearances: Appearance[];
  totalMatches: number;
  /** Only a linked account counts: no explicit pick, no guess by frequency. */
  confirmedOnly?: boolean;
  /** SteamIDs present in every FACEIT match of the linked account (one of them is the user); null = not known. */
  faceitSteamIds?: string[] | null;
}

/** The players who were in every one of these line-ups; null without any. */
export function inEveryLineup(lineups: string[][]): string[] | null {
  const known = lineups.filter((l) => l.length > 0);
  if (known.length === 0) return null;
  return known.reduce((common, l) => common.filter((id) => l.includes(id)));
}

/**
 * Is the player on screen the account's own player? False for a teammate picked
 * with ?player=, also when we can't tell who the user is: their matches must not
 * tick off the account's goals.
 */
export function isOwnPlayer(opts: ResolveOptions): boolean {
  const own = resolvePlayer({ ...opts, requested: null }).steamId;
  return own != null && resolvePlayer(opts).steamId === own;
}

export function resolvePlayer(opts: ResolveOptions): Resolved {
  const all = playerCandidates(opts.appearances);
  const candidates = all.slice(0, MAX_CANDIDATES);
  const has = (id: string | null | undefined) => !!id && all.some((c) => c.steamId === id);

  if (!opts.confirmedOnly && has(opts.requested)) return { steamId: opts.requested!, how: "requested", candidates };
  if (has(opts.sessionSteamId)) return { steamId: opts.sessionSteamId!, how: "steam", candidates };
  const nick = opts.faceitNickname?.trim().toLowerCase();
  if (nick && !(opts.confirmedOnly && opts.sessionSteamId)) {
    const confirmed = (c: Candidate) =>
      !opts.confirmedOnly ||
      (opts.faceitSteamIds ? opts.faceitSteamIds.includes(c.steamId) : c.matches >= FREQUENT_SHARE * opts.totalMatches);
    const hit = all.find(
      (c) => confirmed(c) && opts.appearances.some((a) => a.steamId === c.steamId && a.name.trim().toLowerCase() === nick)
    );
    if (hit) return { steamId: hit.steamId, how: "faceit", candidates };
  }
  if (opts.confirmedOnly) return { steamId: null, how: "none", candidates };
  const [top, second] = all;
  if (
    top &&
    top.matches >= 2 &&
    top.matches >= FREQUENT_SHARE * opts.totalMatches &&
    (!second || top.matches > second.matches)
  ) {
    return { steamId: top.steamId, how: "frequent", candidates };
  }
  return { steamId: null, how: "none", candidates };
}
