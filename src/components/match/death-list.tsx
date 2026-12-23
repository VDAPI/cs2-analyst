import { ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { Nums } from "./situation-parts";
import type { DeathView } from "./situation-view";

/** Every death of the match, one line each: when, who, with what, and what the demo says about it. Opens its clip. */
export function DeathList({
  deaths,
  active,
  onActive,
  onWatch,
}: {
  deaths: DeathView[];
  /** Key of the death pointed at, here or on the map. */
  active: string | null;
  onActive: (key: string | null) => void;
  onWatch: (key: string) => void;
}) {
  const t = useT();
  return (
    <ul className="divide-y divide-[var(--border)]">
      {deaths.map((d) => (
        <li key={d.key}>
          <button
            type="button"
            onClick={() => onWatch(d.key)}
            onPointerEnter={(e) => e.pointerType === "mouse" && onActive(d.key)}
            onPointerLeave={() => onActive(null)}
            onFocus={() => onActive(d.key)}
            onBlur={() => onActive(null)}
            data-active={d.key === active}
            aria-label={t("raport.gora.dead.open", { round: d.round, time: d.time, name: d.killer })}
            className="group grid min-h-11 w-full grid-cols-[84px_minmax(0,1fr)_16px] items-center gap-x-3 px-3 py-1.5 text-left text-sm transition-colors duration-150 hover:bg-[var(--surface-2)] data-[active=true]:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
          >
            <span className="whitespace-nowrap font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">
              <b className="font-semibold text-[var(--text-primary)]">R{d.round}</b> {d.time}
            </span>
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="min-w-0 max-w-full truncate">
                {d.killer} <span className="text-[var(--text-secondary)]">{d.weapon}</span>
                {d.headshot && <span className="ml-1.5 text-xs text-[var(--text-tertiary)]">{t("raport.gora.headshot")}</span>}
              </span>
              {(d.place || d.mistake || d.facts.length > 0) && (
                <span className="text-[13px] text-[var(--text-secondary)] sm:ml-auto sm:text-right">
                  {d.place && <span className="text-[var(--text-primary)]">{d.place}</span>}
                  {d.place && (d.mistake || d.facts.length > 0) && " · "}
                  {d.mistake && <span className="font-medium text-[var(--mistake)]">{d.mistake}</span>}
                  {d.mistake && d.facts.length > 0 && " · "}
                  <Nums>{d.facts.join(" · ")}</Nums>
                </span>
              )}
            </span>
            <ChevronRight
              className="h-4 w-4 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden
            />
          </button>
        </li>
      ))}
    </ul>
  );
}
