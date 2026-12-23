"use client";

import { InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

/** Smaller changes are noise next to the model's own error; not worth a line. */
const MIN_IMPACT_PP = 1;

/**
 * "−18 pp szansy na rundę" on a finding card, with "61% → 43%" under the (i). The
 * finding carries `wp` only where the model passed its CS2 check (reliability.ts).
 */
export function FindingImpact({ wp }: { wp: { before: number; after: number; kind: string } }) {
  const t = useT();
  const pp = Math.round((wp.after - wp.before) * 100);
  if (pp > -MIN_IMPACT_PP) return null;
  const change = t("winprob.beforeAfter", { before: Math.round(wp.before * 100), after: Math.round(wp.after * 100) });
  const cost = t("winprob.cost", { pp: `−${-pp}` });
  const isDeath = wp.kind === "death" || wp.kind === "mate_death";
  return (
    <div className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
      {cost}
      <InfoPopover label={cost}>
        <span className="font-mono">{change}</span>
        {isDeath && <p className="mt-1">{t("winprob.deathUpperBound")}</p>}
      </InfoPopover>
    </div>
  );
}
