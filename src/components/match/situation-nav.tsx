import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";
import { DeathMark } from "./situation-parts";
import type { SituationView } from "./situation-view";

/** The list the clip window steps through: round, time and what it was, the open one marked. */
export function SituationNav({ list, current, onPick }: { list: SituationView[]; current: string; onPick: (key: string) => void }) {
  const t = useT();
  const root = useRef<HTMLUListElement>(null);
  // Keeps the open one in sight inside the list, never moving the window.
  useEffect(() => {
    const el = root.current;
    const on = el?.querySelector<HTMLElement>("[aria-current=true]");
    if (el && on) el.scrollTop = on.offsetTop - (el.clientHeight - on.clientHeight) / 2;
  }, [current]);
  return (
    <ul
      ref={root}
      aria-label={t("raport.gora.clip.list")}
      className="relative -mx-4 shrink-0 divide-y divide-[var(--border)] border-y border-[var(--border)] lg:-mx-5 lg:min-h-[123px] lg:flex-1 lg:overflow-y-auto [scrollbar-width:thin]"
    >
      {list.map((s) => (
        <li key={s.key}>
          <button
            type="button"
            onClick={() => onPick(s.key)}
            aria-current={s.key === current || undefined}
            className="flex h-11 w-full items-center gap-3 px-4 text-left text-sm transition-colors duration-150 hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none aria-[current=true]:bg-[var(--surface-2)] aria-[current=true]:shadow-[inset_3px_0_0_var(--accent)] lg:h-10 lg:px-5"
          >
            <span className="w-[84px] shrink-0 whitespace-nowrap font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">
              <b className="font-semibold text-[var(--text-primary)]">R{s.round}</b> {s.time}
            </span>
            <span className="min-w-0 flex-1 truncate">{s.rows[0]?.name ?? s.good?.text ?? (s.death?.name || t("raport.gora.dead.name"))}</span>
            {s.rows[0] ? s.death && <DeathMark label={t("raport.gora.death")} /> : <span className="shrink-0 text-[var(--text-secondary)]">{s.good?.name ?? s.death?.weapon}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
