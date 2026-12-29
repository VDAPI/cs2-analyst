import { ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/format";
import { cn } from "@/lib/utils/cn";
import { Nums } from "./situation-parts";
import type { DeathView } from "./situation-view";

/** A callout that is only a letter says what it is: "bombsite A". */
export const placeText = (name: string, t: TFunction) => (/^[AB]$/.test(name) ? t("raport.smierci.site", { name }) : name);

/**
 * One death, always two lines of the same height: when, who with what, where,
 * and the one fact worth knowing; the bar on the left is the side, as on the
 * map. Opens its clip.
 */
export function DeathRow({
  death: d,
  active,
  onActive,
  onWatch,
  className,
}: {
  death: DeathView;
  /** Pointed at, here or on the map. */
  active: boolean;
  onActive: (key: string | null) => void;
  onWatch: (key: string) => void;
  className?: string;
}) {
  const t = useT();
  return (
    <li className={cn("min-w-0", className)}>
      <button
        type="button"
        onClick={() => onWatch(d.key)}
        onPointerEnter={(e) => e.pointerType === "mouse" && onActive(d.key)}
        onPointerLeave={() => onActive(null)}
        onFocus={() => onActive(d.key)}
        onBlur={() => onActive(null)}
        data-active={active}
        aria-label={t("raport.smierci.open", { round: d.round, time: d.time, name: d.killer })}
        className={cn("group relative grid h-full min-h-12 w-full grid-cols-[56px_minmax(0,1fr)_auto_16px] content-center items-baseline gap-x-2.5 bg-[var(--surface-1)] px-3 py-1 text-left leading-5 transition-colors duration-150 hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none data-[active=true]:bg-[var(--surface-2)] before:absolute before:inset-y-2 before:left-0 before:w-0.5 sm:px-5", d.side === "CT" ? "before:bg-[var(--ct-blue)]" : "before:bg-[var(--t-gold)]")}
      >
        <span className={cn("font-mono text-sm font-semibold tabular-nums", d.mistake && "text-[var(--mistake)]")}>R{d.round}</span>
        <span className="truncate text-sm font-medium">{d.killer}</span>
        <span className="max-w-32 truncate text-right text-sm">{d.place && placeText(d.place, t)}</span>
        <ChevronRight
          className="row-span-2 h-4 w-4 self-center text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden
        />
        <span className="truncate font-mono text-xs tabular-nums text-[var(--text-secondary)]">{d.time}</span>
        <span className="truncate text-xs text-[var(--text-secondary)]">
          {d.weapon}
          {d.headshot && ` · ${t("raport.gora.headshot")}`}
          {d.distance != null && (
            <span className="hidden sm:inline">
              {" · "}
              <span className="font-mono">{d.distance}</span>&nbsp;m
            </span>
          )}
        </span>
        <span className={cn("whitespace-nowrap text-right text-xs", d.mistake ? "font-medium text-[var(--mistake)]" : "text-[var(--text-secondary)]")}>
          {d.mistake ?? <Nums>{d.fact}</Nums>}
        </span>
      </button>
    </li>
  );
}
