"use client";

import { Check } from "lucide-react";
import { Panel } from "@/components/studio";
import { Button } from "@/components/ui";
import type { HeatMatch } from "@/lib/analysis/duel-zones-load";
import { DEFAULT_MATCHES } from "@/lib/analysis/duel-zones";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { formatShortDate } from "@/lib/utils/formatters";

export const MATCHES_PANEL = "heatmapy.mecze";

interface HeatmapMatchesProps {
  matches: HeatMatch[];
  selected: ReadonlySet<string>;
  /** null = the default, the latest ones. */
  onSelect: (ids: string[] | null) => void;
  ours: boolean;
}

/** Which matches count: result, rival and date, so a match can be told from another. */
export function HeatmapMatches({ matches, selected, onSelect, ours }: HeatmapMatchesProps) {
  const t = useT();
  const usable = matches.filter((m) => m.side !== null);
  const count = t("heatmaps.selected", { n: selected.size, of: usable.length });
  return (
    <Panel
      id={MATCHES_PANEL}
      title={t("heatmaps.matches")}
      className="grow-0"
      summary={count}
      actions={
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-1 font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">{count}</span>
          {usable.length > DEFAULT_MATCHES && (
            <Button variant="ghost" size="sm" onClick={() => onSelect(null)}>
              {t("heatmaps.lastMatches", { n: DEFAULT_MATCHES })}
            </Button>
          )}
          {selected.size < usable.length && (
            <Button variant="ghost" size="sm" onClick={() => onSelect(usable.map((m) => m.id))}>
              {t("heatmaps.all")}
            </Button>
          )}
        </div>
      }
    >
      <ul className="max-h-80 divide-y divide-[var(--divider)] overflow-y-auto">
        {matches.map((m) => {
          const on = selected.has(m.id);
          const last = on && selected.size === 1;
          const [own, enemy] = m.score;
          const row = "flex min-h-10 w-full items-center gap-3 px-3 text-left text-sm sm:px-5 pointer-coarse:min-h-11";
          const facts = (
            <>
              <span className={cn("w-12 shrink-0 font-mono font-semibold tabular-nums", on ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>
                <span className={cn(on && ours && own > enemy && "text-[var(--accent-2)]")}>{own}</span>:{enemy}
              </span>
              <span className={cn("min-w-0 flex-1 truncate", on ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>{m.rival}</span>
              {m.side === null && ours && <span className="shrink-0 text-xs text-[var(--text-tertiary)]">{t("heatmaps.notOurs")}</span>}
              <span className="shrink-0 font-mono text-[13px] tabular-nums text-[var(--text-tertiary)]">{formatShortDate(m.date)}</span>
            </>
          );
          // Not ours: nothing to tick, so no box; the columns stay in line.
          if (m.side === null)
            return (
              <li key={m.id} className={cn(row, "pl-[42px] sm:pl-[50px]")}>
                {facts}
              </li>
            );
          return (
            <li key={m.id}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={last}
                onClick={() => onSelect(usable.filter((u) => (u.id === m.id ? !on : selected.has(u.id))).map((u) => u.id))}
                className={cn(row, "hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none disabled:pointer-events-none")}
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid h-[18px] w-[18px] shrink-0 place-items-center rounded border",
                    on ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]" : "border-[var(--border-hover)]"
                  )}
                >
                  {on && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                </span>
                {facts}
              </button>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
