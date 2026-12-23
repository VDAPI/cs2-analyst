/**
 * The public player profile (/u/<slug>): one loader for the page, its metadata
 * and the Discord image, so all three show the same numbers.
 *
 * Everything on it can be read by anyone with the link, so:
 * - who the player is must be confirmed by a linked account (`confirmedOnly`);
 * - role, FACEIT level with nickname, maps and clips need the player's consent,
 *   one switch each in Settings (`User.publicProfileShow`), all off by default.
 *   Detected roles, the level and clips are not read without it; the maps and the
 *   nickname are (the matches and the player's identity need them), so
 *   `buildPublicProfile` is what keeps all of it out of the result;
 * - no verdicts and no mistakes, no match id and no SteamID, not even for a
 *   clip: the browser asks for those by the clip's token when it is played
 *   (`loadClipSource`). The replay data it then reads does hold the SteamIDs of
 *   that round's players, and the consent for clips says so
 *   (`publicProfile.effectClips`).
 *
 * What is always public is listed for the player in Settings
 * (`publicProfile.infoAlways`); keep that text true when this file changes.
 *
 * The rules are pure (`buildPublicProfile` and what it calls), covered by
 * `npm run test:progress`; `loadPublicProfile` is the DB side.
 */
import { cache } from "react";
import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { clipDuration, type ClipShare } from "@/lib/clips/clip";
import { parseClipShare } from "@/lib/clips/clip-schema";
import { asRoleDefaults, isSideRole, type RoleSide, type UsualRoles } from "@/lib/roles/effective";
import type { Role } from "@/lib/roles/roles";
import { roleCounts } from "@/lib/roles/view";
import { resolveLocale, type Locale } from "@/lib/i18n/config";
import { enoughTries } from "@/lib/friends/ranking";
import { isShareToken, isValidSlug, normalizeSlug } from "@/lib/sharing/share";
import { computeBadges, type Badge } from "./badges";
import { loadProgress } from "./load";
import { loadMatchLog } from "./match-log";
import {
  PROGRESS_WINDOW,
  aggregateWindow,
  buildHistory,
  matchResult,
  progressMetric,
  type MatchInput,
  type MatchPoint,
  type ProgressMetricDef,
} from "./metrics";

// ─── Consent ───────────────────────────────────────────────

/** `User.publicProfileShow`: what the player agreed to show on top of the basics. */
export const publicProfileShowSchema = z
  .object({ role: z.boolean(), faceit: z.boolean(), maps: z.boolean(), clips: z.boolean() })
  .strict();
export type PublicProfileShow = z.infer<typeof publicProfileShowSchema>;

export const SHOW_NOTHING: PublicProfileShow = { role: false, faceit: false, maps: false, clips: false };

/** The stored consent; anything missing or malformed means no consent at all. */
export function parsePublicProfileShow(json: unknown): PublicProfileShow {
  const r = publicProfileShowSchema.safeParse(json);
  return r.success ? r.data : { ...SHOW_NOTHING };
}

// ─── Shape ─────────────────────────────────────────────────

export type PublicResult = MatchPoint["result"];

export interface PublicMatch {
  date: string;
  /** null without consent to show maps. */
  map: string | null;
  own: number;
  opp: number;
  result: PublicResult;
  rating: number | null;
}

export interface PublicFormMetric {
  key: string;
  unit: string;
  decimals: number;
  direction: ProgressMetricDef["direction"];
  /** Over the whole window, as on the card. */
  value: number | null;
  /** Enough tries behind it; without them it is not shown. */
  enough: boolean;
  points: Array<{ date: string; map: string | null; value: number | null }>;
}

export interface PublicMap {
  map: string;
  wins: number;
  played: number;
}

/** A live public clip link; its token already opens the clip for anyone. */
export interface PublicClip {
  token: string;
  map: string;
  round: number;
  clip: ClipShare;
}

/** The rest a clip needs to play; fetched on play, never in the page. */
export interface ClipSource {
  matchId: string;
  steamId: string;
}

export interface PublicProfile {
  slug: string;
  /** The owner's language: a link preview has no viewer to ask, so its image and text use it. */
  locale: Locale;
  name: string;
  image: string | null;
  /** Shown with the level, under the same consent. */
  faceitNickname: string | null;
  /** The player's analysed matches in total. */
  analyses: number;
  /** Averages over the last `matches` (at most PROGRESS_WINDOW) matches. */
  stats: { matches: number; rating: number | null; adr: number | null; kd: number | null };
  /** Results of the same matches, oldest → newest. */
  results: PublicResult[];
  roles: { T: Role | null; CT: Role | null };
  faceitLevel: number | null;
  maps: PublicMap[];
  /** How many of the latest matches `maps` counts. */
  mapMatches: number;
  clips: PublicClip[];
  /** The same matches, newest first. */
  matches: PublicMatch[];
  form: PublicFormMetric[];
  /** Earned only (progress towards "clean match" would give away the mistakes), hardest first. */
  badges: Badge[];
}

/** Results and neutral mechanics; nothing that counts mistakes. */
const FORM_METRICS = ["rating", "adr", "kd", "kill_hs", "first_bullet", "crosshair"];
export const PROFILE_MAPS = 3;
export const PROFILE_CLIPS = 6;
/** Fewer matches with a known role on a side than this → no role for it. */
export const MIN_ROLE_MATCHES = 3;

/** Hardest first; a badge that isn't listed goes last. */
const BADGE_ORDER: readonly string[] = [
  "improver",
  "clean_match",
  "mvp",
  "clutch_king",
  "headhunter",
  "still_shooter",
  "fast_stop",
  "opener",
  "win_streak",
  "goal_reached",
  "ten_analyses",
  "first_analysis",
];
const badgeRank = (b: Badge) => (BADGE_ORDER.includes(b.key) ? BADGE_ORDER.indexOf(b.key) : BADGE_ORDER.length);

// ─── Rules (pure) ──────────────────────────────────────────

/** Most played maps with won / played (a draw counts as played). */
export function topMaps(matches: MatchInput[], max = PROFILE_MAPS): PublicMap[] {
  const by = new Map<string, PublicMap>();
  for (const m of matches) {
    const cur = by.get(m.map) ?? { map: m.map, wins: 0, played: 0 };
    cur.played++;
    if (matchResult(m).result === "W") cur.wins++;
    by.set(m.map, cur);
  }
  return [...by.values()].sort((a, b) => b.played - a.played || b.wins - a.wins || a.map.localeCompare(b.map)).slice(0, max);
}

export interface RoleRow {
  matchId: string;
  side: string;
  role: string | null;
}

/**
 * The role shown per side: the player's own "usual role" when they set one,
 * else the most common one of the window (a match corrected by hand counts as
 * corrected), newest first on a tie, from MIN_ROLE_MATCHES matches up.
 */
export function publicRoles(opts: {
  /** Detected roles (NormSample). */
  detected: RoleRow[];
  /** Per-match corrections (RoleOverride). */
  corrected: RoleRow[];
  usual: UsualRoles | null;
  /** Match ids, newest first. */
  matchIds: string[];
}): PublicProfile["roles"] {
  const pick = (side: RoleSide): Role | null => {
    const usual = opts.usual?.[side];
    if (usual && isSideRole(side, usual)) return usual;
    const roles = opts.matchIds.map((id) => {
      const of = (rows: RoleRow[]) => rows.find((r) => r.matchId === id && r.side === side)?.role;
      const role = of(opts.corrected) ?? of(opts.detected);
      return isSideRole(side, role) ? role : null;
    });
    if (roles.filter(Boolean).length < MIN_ROLE_MATCHES) return null;
    return roleCounts(roles)[0]?.role ?? null;
  };
  return { T: pick("T"), CT: pick("CT") };
}

export interface ShareRowInput {
  token: string;
  matchId: string;
  kind: string;
  steamId: string | null;
  roundNumber: number | null;
  revokedAt: Date | null;
  clip: unknown;
  match: { map: string };
}

/** Live links to this player's highlights. A shared mistake or a cut of the replay stays off the profile. */
export function publicClips(shares: ShareRowInput[], steamId: string, max = PROFILE_CLIPS): PublicClip[] {
  const out: PublicClip[] = [];
  const seen = new Set<string>();
  for (const s of shares) {
    if (s.kind !== "clip" || s.revokedAt || s.steamId !== steamId || s.roundNumber == null || !isShareToken(s.token)) continue;
    const clip = parseClipShare(s.clip);
    if (!clip || clip.kind === "finding" || clip.kind === "replay") continue;
    const key = `${s.matchId}:${s.roundNumber}:${clip.kind}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // Only what its card needs: no enemy, no finding fields, no drawings, no ids (see ClipSource).
    const { from, to, segments, focus, kind, clutch, retake, kills, marks, defuse, follow } = clip;
    out.push({
      token: s.token,
      map: s.match.map,
      round: s.roundNumber,
      clip: { from, to, segments, focus, kind, clutch, retake, kills, marks, defuse, follow },
    });
    if (out.length === max) break;
  }
  return out;
}

/**
 * The account's name, else the in-game one. On FACEIT that is the FACEIT
 * nickname, so without its consent the address stands in for it.
 */
function publicName(user: BuildInput["user"], inGame: string | undefined, slug: string, showFaceit: boolean): string {
  const own = user.name?.trim();
  if (own) return own;
  const isNick = inGame?.trim().toLowerCase() === user.faceitNickname?.trim().toLowerCase();
  return (showFaceit || !isNick ? inGame?.trim() : "") || slug;
}

const validLevel = (v: number | null | undefined) => (v != null && Number.isInteger(v) && v >= 1 && v <= 10 ? v : null);

export interface BuildInput {
  slug: string;
  user: { name: string | null; image: string | null; faceitNickname: string | null; locale: string };
  show: PublicProfileShow;
  analyses: number;
  /** The player's latest matches with full stats, oldest → newest. */
  matches: MatchInput[];
  /** All of them for the maps and the badges, scoreboard-level only (`loadMatchLog`); defaults to `matches`. */
  log?: MatchInput[];
  goalsAchieved: string[];
  roles?: PublicProfile["roles"] | null;
  faceitLevel?: number | null;
  clips?: PublicClip[];
}

/** Everything the profile shows; whatever lacks consent is dropped here, whoever passed it in. */
export function buildPublicProfile({ slug, user, show, analyses, matches, log = matches, goalsAchieved, roles, faceitLevel, clips }: BuildInput): PublicProfile {
  const recent = matches.slice(-PROGRESS_WINDOW);
  const history = buildHistory(recent);
  const window = aggregateWindow(recent);
  const map = (h: MatchPoint) => (show.maps ? h.map : null);
  const form = FORM_METRICS.flatMap((key): PublicFormMetric[] => {
    // The metric list changes over time: a metric that is gone is skipped.
    const def = progressMetric(key);
    if (!def) return [];
    const points = history.map((h) => ({ date: h.date, map: map(h), value: h.values[def.key]?.value ?? null }));
    if (points.every((p) => p.value == null)) return [];
    return [{ key, unit: def.unit, decimals: def.decimals, direction: def.direction, value: window[def.key]?.value ?? null, enough: enoughTries(def, window[def.key], recent), points }];
  });
  return {
    slug,
    locale: resolveLocale(user.locale, null),
    name: publicName(user, matches.at(-1)?.player.name, slug, show.faceit),
    image: user.image,
    faceitNickname: show.faceit ? user.faceitNickname : null,
    analyses,
    stats: {
      matches: recent.length,
      rating: window.rating?.value ?? null,
      adr: window.adr?.value ?? null,
      kd: window.kd?.value ?? null,
    },
    results: history.map((h) => h.result),
    roles: (show.role && roles) || { T: null, CT: null },
    faceitLevel: show.faceit ? validLevel(faceitLevel) : null,
    maps: show.maps ? topMaps(log) : [],
    mapMatches: show.maps ? log.length : 0,
    clips: show.clips ? (clips ?? []) : [],
    matches: history
      .map((h) => ({ date: h.date, map: map(h), own: h.own, opp: h.opp, result: h.result, rating: h.values.rating?.value ?? null }))
      .reverse(),
    form,
    badges: computeBadges(log, goalsAchieved)
      .filter((b) => b.earned)
      .sort((a, b) => badgeRank(a) - badgeRank(b))
      .map((b) => ({ ...b, matchId: null })),
  };
}

/**
 * Does the address give away the FACEIT nickname? Addresses suggested before
 * v4 could be made from it. Settings then says so; it is never changed behind
 * the player's back, because links to it are already out there.
 */
export function slugShowsNick(slug: string | null, name: string | null, faceitNickname: string | null): boolean {
  const nick = normalizeSlug(faceitNickname ?? "");
  // A public name that holds the nickname gives it away by the player's own choice.
  return slug != null && nick.length > 2 && slug.includes(nick) && !normalizeSlug(name ?? "").includes(nick);
}

// ─── Text shared by the page, its metadata and the image ───

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** T role first, then CT; one entry when the player snipes on both sides. */
export function profileRoleList(roles: PublicProfile["roles"]): Array<{ side: RoleSide | null; role: Role }> {
  if (roles.T && roles.T === roles.CT) return [{ side: null, role: roles.T }];
  return (["T", "CT"] as const).flatMap((side) => (roles[side] ? [{ side, role: roles[side] }] : []));
}

/** Up to two letters for the avatar. */
export function initials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const letters = words.length > 1 ? words.slice(0, 2).map((w) => [...w][0]) : [...(words[0] ?? "?")].slice(0, 2);
  return letters.join("").toUpperCase();
}

/** "0:14" */
export function clipLength(clip: ClipShare): string {
  const s = Math.max(1, Math.round(clipDuration(clip.segments)));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// ─── Loader ────────────────────────────────────────────────

/** The live profile at this address, or null. `cache`: the page and its metadata share one read. */
export const loadPublicProfile = cache(async (slug: string): Promise<PublicProfile | null> => {
  if (!isValidSlug(slug)) return null;
  const user = await prisma.user.findFirst({
    where: { publicSlug: slug, publicProfile: true },
    select: { id: true, name: true, image: true, steamId: true, faceitNickname: true, locale: true, publicProfileShow: true, roleDefaults: true },
  });
  if (!user) return null;
  const show = parsePublicProfileShow(user.publicProfileShow);

  const [progress, goals] = await Promise.all([
    loadProgress(prisma, {
      userId: user.id,
      sessionSteamId: user.steamId,
      faceitNickname: user.faceitNickname,
      confirmedOnly: true,
      limit: PROGRESS_WINDOW,
    }),
    prisma.goal.findMany({ where: { userId: user.id, achievedAt: { not: null } }, select: { achievedAt: true } }),
  ]);
  const { steamId, matches } = progress;
  const recentIds = matches.map((m) => m.matchId).reverse();

  const [log, roles, faceitLevel, clips] = await Promise.all([
    // The badges and the maps look at every match, on a few columns each.
    steamId && progress.playerMatches > matches.length ? loadMatchLog(user.id, steamId) : matches,
    show.role && steamId ? loadRoles(user.id, steamId, recentIds, asRoleDefaults(user.roleDefaults)?.[steamId] ?? null) : null,
    show.faceit && steamId ? loadFaceitLevel(user.id, steamId) : null,
    show.clips && steamId ? loadClips(user.id, steamId) : [],
  ]);

  return buildPublicProfile({
    slug,
    user,
    show,
    analyses: progress.playerMatches,
    matches,
    log,
    goalsAchieved: goals.flatMap((g) => (g.achievedAt ? [g.achievedAt.toISOString()] : [])),
    roles,
    faceitLevel,
    clips,
  });
});

async function loadRoles(userId: string, steamId: string, matchIds: string[], usual: UsualRoles | null) {
  const [detected, corrected] = await Promise.all([
    prisma.normSample.findMany({
      where: { matchId: { in: matchIds }, steamId, side: { in: ["T", "CT"] } },
      select: { matchId: true, side: true, role: true },
    }),
    prisma.roleOverride.findMany({
      where: { userId, matchId: { in: matchIds }, steamId },
      select: { matchId: true, side: true, role: true },
    }),
  ]);
  return publicRoles({ detected, corrected, usual, matchIds });
}

/** The FACEIT level stored with the player's latest match that has one. */
async function loadFaceitLevel(userId: string, steamId: string): Promise<number | null> {
  const row = await prisma.matchPlayer.findFirst({
    where: { steamId, rankType: "faceit", match: { upload: { kind: "PLAYER", userId, deletedAt: null } } },
    orderBy: { match: { date: "desc" } },
    select: { rankValue: true },
  });
  return row?.rankValue ?? null;
}

async function loadClips(userId: string, steamId: string): Promise<PublicClip[]> {
  const shares = await prisma.share.findMany({
    where: { userId, steamId, kind: "clip", revokedAt: null, match: { upload: { userId, deletedAt: null } } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      token: true,
      matchId: true,
      kind: true,
      steamId: true,
      roundNumber: true,
      revokedAt: true,
      clip: true,
      match: { select: { map: true } },
    },
  });
  return publicClips(shares, steamId);
}

/** What it takes to play a clip shown on this profile, or null when it isn't (or no longer) shown there. */
export async function loadClipSource(slug: string, token: string): Promise<ClipSource | null> {
  if (!isValidSlug(slug) || !isShareToken(token)) return null;
  const share = await prisma.share.findFirst({
    where: { token, kind: "clip", revokedAt: null, user: { publicSlug: slug, publicProfile: true }, match: { upload: { deletedAt: null } } },
    select: { matchId: true, steamId: true, roundNumber: true, token: true, kind: true, revokedAt: true, clip: true, match: { select: { map: true } }, user: { select: { publicProfileShow: true } } },
  });
  if (!share?.steamId || !parsePublicProfileShow(share.user.publicProfileShow).clips) return null;
  // The same rule as on the page: a shared mistake isn't a clip of the profile.
  return publicClips([share], share.steamId).length > 0 ? { matchId: share.matchId, steamId: share.steamId } : null;
}

/**
 * For an empty profile: is the viewer its owner, and could they fix it by
 * linking an account? null = somebody else (or nobody signed in).
 */
export async function emptyProfileOwner(slug: string, viewerId: string | undefined): Promise<{ linked: boolean } | null> {
  if (!viewerId) return null;
  const user = await prisma.user.findFirst({
    where: { id: viewerId, publicSlug: slug },
    select: { steamId: true, faceitNickname: true },
  });
  return user && { linked: Boolean(user.steamId || user.faceitNickname) };
}
