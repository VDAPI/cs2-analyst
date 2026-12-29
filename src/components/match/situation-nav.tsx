import { useEffect, useRef } from "react";
import { useT } from "@/lib/i18n/client";
import type { SituationView } from "./situation-view";

/** The list the clip window steps through: round, time, what it was and who did it, the open one marked. */
export function SituationNav({ list, current, onPick }: { list: SituationView[]; current: string; onPick: (key: string) => void }) {
  const t = useT();
  const root = useRef<HTMLUListElement>(null);
  // One cause in every row says nothing: then the rows differ by who and where.
  const oneCause = new Set(list.map((s) => s.rows[0]?.name)).size === 1;
  const wordsOf = (s: SituationView): [string, string | null | undefined] => {
    const killer = s.death?.name || null;
    if (!s.rows[0]) return [s.good?.text ?? killer ?? t("raport.gora.dead.name"), s.good?.name ?? s.death?.weapon];
    return oneCause && killer ? [killer, s.place] : [s.rows[0].name, [killer, s.place].filter(Boolean).join(" · ")];
  };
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
      {list.map((s) => {
        const [what, detail] = wordsOf(s);
        return (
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
              <span className="min-w-0 flex-1 truncate">{what}</span>
              <span className="max-w-[55%] shrink-0 truncate text-[var(--text-secondary)]">{detail}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
