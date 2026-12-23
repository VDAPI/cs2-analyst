"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { MapThumb } from "@/components/match/map-thumb";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/format";
import type { ClipHighlight, ClipMatch } from "@/lib/clips/load";
import { formatShortDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { weaponLabel } from "@/lib/utils/weapons";
import { cn } from "@/lib/utils/cn";

/** Identifies a highlight across matches. */
export const clipKey = (m: ClipMatch, h: ClipHighlight) => `${m.id}/${h.key}`;

/** "Retake 2v2", "1v3", "4K": short enough for a phone's row. */
function rowLabel(h: ClipHighlight): string {
  if (h.kind === "retake" && h.retake) return `Retake ${h.retake.ct}v${h.retake.t}`;
  if (h.kind === "clutch") return `1v${h.clutch ?? 1}`;
  return h.kind === "ace" ? "Ace" : h.kind.toUpperCase();
}

/** What a folded match holds: "Retake 2v2 · 2× 2K". */
function summary(all: ClipHighlight[]): string {
  const count = new Map<string, number>();
  for (const h of all) count.set(rowLabel(h), (count.get(rowLabel(h)) ?? 0) + 1);
  return [...count].map(([label, n]) => (n > 1 ? `${n}× ${label}` : label)).join(" · ");
}

/** Kills without a gun have no entry among the weapons. */
const OTHER: Record<string, string> = { hegrenade: "HE", inferno: "Molotov", knife: "Knife" };
const weapons = (h: ClipHighlight) => [...new Set(h.weapons.map((w) => (w.startsWith("knife") ? OTHER.knife : OTHER[w] ?? weaponLabel(w))))].join(", ");

/** Matches, newest first, each folding out its highlights. The first is open. */
export function ClipList({ matches, selected, onSelect }: { matches: ClipMatch[]; selected: string; onSelect: (m: ClipMatch, h: ClipHighlight) => void }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(() => new Set(matches.slice(0, 1).map((m) => m.id)));
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="min-w-0">
      {matches.map((m) => {
        const isOpen = open.has(m.id);
        const n = m.highlights.length;
        return (
          <section key={m.id} className="border-b border-[var(--border)]">
            <h2>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(m.id)}
                className="flex h-14 w-full items-center gap-2 px-2.5 text-left outline-none hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] md:gap-2.5 md:px-3.5"
              >
                <MapThumb map={m.map} size="sm" className="rounded-md" />
                <span className="truncate font-semibold text-[var(--text-primary)]">{mapDisplayName(m.map)}</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{m.score.join(":")}</span>
                <span className="whitespace-nowrap text-[13px] text-[var(--text-tertiary)]">{formatShortDate(m.date)}</span>
                <span className="ml-auto min-w-0 truncate text-[13px] text-[var(--text-secondary)]">
                  {isOpen ? (
                    <>
                      <span className="font-mono">{n}</span> {t(`replay2d.moments.count.${pluralForm(locale, n)}`)}
                    </>
                  ) : (
                    summary(m.highlights)
                  )}
                </span>
                <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform", isOpen && "rotate-180")} />
              </button>
            </h2>
            {isOpen && (
              <ul>
                {m.highlights.map((h) => {
                  const key = clipKey(m, h);
                  const on = key === selected;
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => onSelect(m, h)}
                        className={cn(
                          "grid h-[46px] w-full grid-cols-[94px_minmax(0,1fr)_auto_30px] items-center gap-2.5 px-3 text-left outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] md:px-3.5",
                          on ? "bg-[var(--accent-muted)] shadow-[inset_3px_0_var(--accent)]" : "hover:bg-[var(--surface-2)]"
                        )}
                      >
                        <span className="whitespace-nowrap font-display font-bold text-[var(--text-primary)]">{rowLabel(h)}</span>
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            role="img"
                            aria-label={h.side}
                            className={cn("h-2 w-2 shrink-0 rounded-full", h.side === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]")}
                          />
                          <span className="truncate text-sm text-[var(--text-primary)]">{h.names.join(", ")}</span>
                        </span>
                        <span className="max-w-28 truncate text-xs text-[var(--text-tertiary)]">
                          {weapons(h)}
                        </span>
                        <span className="text-right font-mono text-[13px] tabular-nums text-[var(--text-tertiary)]">R{h.round}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
