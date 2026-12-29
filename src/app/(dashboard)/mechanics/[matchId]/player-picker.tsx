"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, User } from "lucide-react";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/format";
import { cn } from "@/lib/utils/cn";

export interface PickerPlayer {
  steamId: string;
  name: string;
  /** Costly situations of the match. */
  costly: number;
  me: boolean;
}

/** Whose numbers the screen shows: a menu of both teams, as in the report. Remount it (key) after a pick. */
export function PlayerPicker({
  groups,
  selected,
  base,
}: {
  groups: Array<{ label: string; players: PickerPlayer[] }>;
  selected: PickerPlayer;
  /** Path the pick is added to as `?player=`. */
  base: string;
}) {
  const t = useT();
  const costlyText = useCostlyText();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={root} className="relative min-w-0">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={`${t("raport.mechanika.pickPlayer", { name: selected.name })}, ${costlyText(selected.costly)}`}
        onClick={() => setOpen((o) => !o)}
        className="flex h-11 max-w-full items-center gap-2 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] px-3 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-active)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)]"
      >
        <User className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden />
        <span className="max-w-[140px] truncate">{selected.name}</span>
        <Costly n={selected.costly} />
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-40 mt-2 max-h-[60dvh] w-[260px] overflow-y-auto rounded-xl border border-[var(--border-hover)] bg-[var(--surface-2)] p-1.5 shadow-[var(--shadow-lg)] md:left-auto md:right-0">
          {groups.map((g) => (
            <div key={g.label} role="group" aria-label={g.label} className="[&+&]:mt-1 [&+&]:border-t [&+&]:border-[var(--border)] [&+&]:pt-1">
              <p className="px-2.5 pb-1 pt-1.5 text-xs text-[var(--text-tertiary)]">{g.label}</p>
              {g.players.map((p) => (
                <Link
                  key={p.steamId}
                  href={`${base}?player=${p.steamId}`}
                  scroll={false}
                  aria-current={p.steamId === selected.steamId ? "true" : undefined}
                  className="flex min-h-11 items-center gap-2 rounded-lg px-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] aria-[current=true]:bg-[var(--accent-muted)] aria-[current=true]:text-[var(--text-primary)] md:min-h-9"
                >
                  <span className="min-w-0 truncate">{p.name}</span>
                  {p.me && <span className="text-xs text-[var(--accent-hover)]">{t("raport.mechanika.you")}</span>}
                  <span className="ml-auto">
                    <Costly n={p.costly} />
                  </span>
                </Link>
              ))}
            </div>
          ))}
          <p className="border-t border-[var(--border)] px-2.5 pb-1 pt-2 text-xs text-[var(--text-tertiary)]">{t("raport.mechanika.costlyHint")}</p>
        </div>
      )}
    </div>
  );
}

function Costly({ n }: { n: number }) {
  const text = useCostlyText()(n);
  return (
    <span role="img" aria-label={text} title={text} className={cn("font-mono text-sm", n > 0 ? "text-[var(--mistake)]" : "text-[var(--text-tertiary)]")}>
      {n}
    </span>
  );
}

function useCostlyText() {
  const t = useT();
  const locale = useLocale();
  return (n: number) => t(({ one: "raport.mechanika.costlyOne", few: "raport.mechanika.costlyFew", many: "raport.mechanika.costlyMany" } as const)[pluralForm(locale, n)], { n });
}
