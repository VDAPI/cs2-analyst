/**
 * Length limits of the coach's texts, in words. A text over its limit is
 * replaced by the standard one, never cut. Pure.
 */
export const ADVICE_MAX_WORDS = 10;
export const WHY_MAX_WORDS = 15;
export const MATCH_HEADLINE_MAX_WORDS = 8;
export const MATCH_SUMMARY_MAX_WORDS = 25;

/** Words as a reader counts them: a lone dash is not one, "2–3" and "counter-strafe" are one each. */
export function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}
