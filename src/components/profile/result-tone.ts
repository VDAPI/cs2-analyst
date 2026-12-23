import type { PublicResult } from "@/lib/progress/public-profile";

/** One colour per result everywhere on the profile. A lost match is neutral, never red: red means a mistake. */
export const RESULT_TONE: Record<PublicResult, string> = {
  W: "bg-[var(--accent-2)]",
  L: "bg-[var(--text-disabled)]",
  D: "bg-[var(--text-tertiary)]",
};

/** Ratings live between about 0.5 and 1.6, so a match's bar starts at the first (said under the (i)) … */
export const BAR_FROM_RATING = 0.5;
/** … and is full at the second, or at the best one shown. */
const FULL_RATING = 1.6;

/** Height of a match's bar, 0–1; `all` = every rating beside it. */
export function ratingShare(rating: number | null, all: Array<number | null>): number {
  const full = Math.max(FULL_RATING, ...all.map((r) => r ?? 0));
  return Math.max(0, ((rating ?? 0) - BAR_FROM_RATING) / (full - BAR_FROM_RATING));
}

/** Lime is for a rating of at least 1.00 as shown; a weaker one stays white. */
export const strongRating = (rating: number | null) => rating != null && Math.round(rating * 100) >= 100;
