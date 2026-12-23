import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import type { ProgressData } from "@/lib/progress/load";

export const TRAINING_TABS = ["dzis", "porady", "postep"] as const;
export type TrainingTab = (typeof TRAINING_TABS)[number];

/** What every tab of the Training screen gets from the page. */
export interface TrainingContext {
  userId: string;
  /** Resolved player with at least one analysed match; `matches` = the last PLAN_WINDOW, oldest first. */
  data: ProgressData & { steamId: string };
  t: TFunction;
  locale: Locale;
  query: Record<string, string | undefined>;
  /** Link inside the screen that keeps the picked player: `href("postep", { n: "20" })`. */
  href: (tab: TrainingTab, params?: Record<string, string | undefined>) => string;
}

export function trainingHref(tab: TrainingTab, params: Record<string, string | undefined> = {}): string {
  const q = new URLSearchParams();
  if (tab !== "dzis") q.set("tab", tab);
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `/training?${s}` : "/training";
}
