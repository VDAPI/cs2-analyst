"use client";

import { useLocale, useT } from "@/lib/i18n/client";
import { fmtPp } from "@/lib/winprob/format";

/** Smaller changes are noise next to the model's own error; not worth a line. */
const MIN_IMPACT_PP = 1;

/**
 * "−18 pp szansy na rundę" on a finding card, with "61% → 43%" on hover. The
 * finding carries `wp` only where the model passed its CS2 check (reliability.ts).
 */
export function FindingImpact({ wp }: { wp: { before: number; after: number; kind: string } }) {
  const t = useT();
  const locale = useLocale();
  const pp = Math.round((wp.after - wp.before) * 100);
  if (pp > -MIN_IMPACT_PP) return null;
  const change = t("winprob.beforeAfter", { before: Math.round(wp.before * 100), after: Math.round(wp.after * 100) });
  const isDeath = wp.kind === "death" || wp.kind === "mate_death";
  return (
    <p className="text-xs text-[var(--text-secondary)]" title={isDeath ? `${change}. ${t("winprob.deathUpperBound")}` : change}>
      {t("winprob.cost", { pp: fmtPp(pp, locale) })}
    </p>
  );
}
