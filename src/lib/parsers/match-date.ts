/**
 * When a match was played. CS2 demos carry no date, so it comes from around
 * the file, best source first:
 *  1. the FACEIT match room / history entry (exact),
 *  2. a date in the file name (GOTV and server plugins write one),
 *  3. DemoUpload.playedAt: the replay's Last-Modified on Valve's server, or
 *     the uploaded file's own modification time,
 *  4. the upload time.
 * Never the analysis time: a match analysed again keeps its date.
 *
 * Pure module, covered by `npm run test:library`.
 */

/** CS2's release: anything older is a wrong clock, not a match. */
const FIRST_CS2_MATCH = Date.UTC(2023, 2, 22);
/** Clocks of players' machines and ours differ a little. */
const CLOCK_SLACK_MS = 24 * 60 * 60 * 1000;

function plausible(ms: number, uploadedAt: Date): boolean {
  return Number.isFinite(ms) && ms >= FIRST_CS2_MATCH && ms <= uploadedAt.getTime() + CLOCK_SLACK_MS;
}

/**
 * Date in a demo's file name: "auto0-20261215-201500-…" (GOTV),
 * "2026-12-15_20-15-00_…" (MatchZy, Get5). The server's clock is taken as UTC
 * and a bare date as noon: the day is what matters. FACEIT names hold a match
 * id whose digits can look like a date, so they never count.
 */
export function dateFromFileName(fileName: string): Date | null {
  if (faceitIdFromFileName(fileName)) return null;
  const m =
    /(?<![0-9a-z])(20\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:[-_.T ]?([01]\d|2[0-3])[-_.:]?([0-5]\d)(?:[-_.:]?([0-5]\d))?)?(?![0-9a-z])/i.exec(
      fileName
    );
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((v) => (v === undefined ? null : Number(v)));
  const date = new Date(Date.UTC(y!, mo! - 1, d!, h ?? 12, mi ?? 0, s ?? 0));
  // 2026-02-31 rolls over into March: not a date.
  return date.getUTCDate() === d ? date : null;
}

/** Client- or server-supplied time as DemoUpload.playedAt, or null when it can't be right. */
export function playedAtHint(value: unknown, uploadedAt: Date = new Date()): Date | null {
  const ms = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return plausible(ms, uploadedAt) ? new Date(Math.min(ms, uploadedAt.getTime())) : null;
}

export interface MatchDateSources {
  faceitDate?: Date | null;
  fileName: string;
  playedAt?: Date | null;
  uploadedAt: Date;
}

export function pickMatchDate({ faceitDate, fileName, playedAt, uploadedAt }: MatchDateSources): Date {
  for (const d of [faceitDate, dateFromFileName(fileName), playedAt]) {
    if (d && plausible(d.getTime(), uploadedAt)) return d;
  }
  return uploadedAt;
}

/** FACEIT names its demos after the match: "1-<uuid>.dem", often "1-<uuid>-1-1.dem". */
const FACEIT_FILE_ID = /^(1-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

export function faceitIdFromFileName(fileName: string): string | null {
  return FACEIT_FILE_ID.exec(fileName)?.[1].toLowerCase() ?? null;
}
