import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import type { PlanOffer } from "@/lib/billing/plans";

type Counted = "seats" | "analyses" | "kept" | "matches" | "panel" | "rivals" | "boards";

/** "3 mecze drużyny", "30 rywali": a limit with its noun in the right form. */
export function countText(t: TFunction, locale: Locale, what: Counted, n: number): string {
  return t(`billing.count.${what}.${pluralForm(locale, n)}`, { n });
}

/** "3 mecze drużyny, 1 rywal, 3 tablice". */
export function teamToolsText(t: TFunction, locale: Locale, { team }: PlanOffer): string {
  return [
    countText(t, locale, "matches", team.matches),
    countText(t, locale, "rivals", team.rivals),
    countText(t, locale, "boards", team.boards),
  ].join(", ");
}

/** Text with its numbers set in bold mono, each kept on one line with the word after it. */
export function Numbers({ children }: { children: string }) {
  return children.split(/(\d+)/).map((part, i) =>
    i % 2 ? (
      <b key={i} className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
        {part}
      </b>
    ) : (
      part.replace(/^ /, i ? "\u00a0" : " ")
    )
  );
}
