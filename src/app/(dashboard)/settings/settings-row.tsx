"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Info } from "lucide-react";
import { Card } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

/** A titled block of rows, with an optional action next to the title. */
export function SettingsGroup({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="min-w-0">
      <div className="mb-2 flex min-h-5 items-center justify-between gap-3 px-1">
        <h2 className="label-overline text-[var(--text-tertiary)]">{title}</h2>
        {action}
      </div>
      <Card className="divide-y divide-[var(--border)] overflow-hidden p-0 md:p-0">{children}</Card>
    </section>
  );
}

const ICON_TONE = {
  neutral: "bg-[var(--surface-3)] text-[var(--text-secondary)]",
  accent: "bg-[var(--accent-muted)] text-[var(--accent)]",
  faceit: "bg-[var(--faceit-muted)] text-[var(--faceit)]",
};

interface SettingsRowProps {
  id?: string;
  icon: React.ReactNode;
  tone?: keyof typeof ICON_TONE;
  title: string;
  status?: React.ReactNode;
  /** One short explanation behind an (i) button. */
  info?: string;
  /** A line that is always visible under the row. */
  note?: React.ReactNode;
  /** Buttons or a switch on the right. */
  action?: React.ReactNode;
  /** Details that unfold in place. */
  panel?: React.ReactNode;
  /** Unfolds the details whenever it becomes true. */
  openWhen?: boolean;
}

/** One line of the settings screen: icon, name, status, action. */
export function SettingsRow({
  id,
  icon,
  tone = "neutral",
  title,
  status,
  info,
  note,
  action,
  panel,
  openWhen = false,
}: SettingsRowProps) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const infoId = useId();
  const [open, setOpen] = useState(openWhen);
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    if (openWhen) setOpen(true);
  }, [openWhen]);

  // Links from other screens and from Discord (/settings#discord) point at
  // something inside a closed row.
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target || !ref.current?.contains(target)) return;
    setOpen(true);
    ref.current.scrollIntoView({ block: "start" });
  }, []);

  return (
    <div id={id} ref={ref} className="scroll-mt-4">
      <div className="relative flex min-h-[60px] items-center gap-3 px-4 py-2">
        <span className={cn("grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[10px]", ICON_TONE[tone])} aria-hidden>
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 sm:gap-x-3">
          <div className="flex min-w-0 items-center text-sm font-semibold text-[var(--text-primary)]">
            {title}
            {info && (
              <button
                type="button"
                aria-label={t("settings.infoAbout", { name: title })}
                aria-expanded={infoOpen}
                aria-controls={infoId}
                onClick={() => setInfoOpen(!infoOpen)}
                className="relative z-10 -my-3 -mr-2 grid h-11 w-9 place-items-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none"
              >
                <Info className="h-4 w-4" aria-hidden />
              </button>
            )}
          </div>
          {status}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {action && <div className="relative z-10 flex items-center gap-2">{action}</div>}
          {panel && (
            // The ::after covers the row, so a tap anywhere on it unfolds the details.
            <button
              type="button"
              aria-label={t("settings.detailsOf", { name: title })}
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen(!open)}
              className="grid h-11 w-6 place-items-center text-[var(--text-tertiary)] after:absolute after:inset-0 hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]"
            >
              <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
            </button>
          )}
        </div>
      </div>
      {info && (
        <p id={infoId} hidden={!infoOpen} className="px-4 pb-3 text-[13px] text-[var(--text-secondary)] sm:pl-[66px]">
          {info}
        </p>
      )}
      {note && <div className="px-4 pb-3 text-[13px] text-[var(--text-secondary)] sm:pl-[66px]">{note}</div>}
      {/* Stays mounted when closed: a half-typed address or a Discord code must survive folding. */}
      {panel && (
        <div id={panelId} hidden={!open} className="border-t border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 sm:pl-[66px]">
          {panel}
        </div>
      )}
    </div>
  );
}

/** Dot and word: green when on, hollow when not. */
export function StatusDot({ on = false, children }: { on?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 items-center gap-1.5 text-[13px]",
        on ? "text-[var(--good)]" : "text-[var(--text-tertiary)]"
      )}
    >
      <span
        aria-hidden
        className={cn("h-2 w-2 shrink-0 rounded-full border-[1.5px] border-current", on && "bg-current")}
      />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** On/off switch with a 44 px touch target. */
export function Switch({
  checked,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group flex h-11 w-11 items-center justify-center focus-visible:outline-none disabled:opacity-40"
    >
      <span
        className={cn(
          "flex h-6 w-[42px] items-center rounded-full border px-[3px] transition-colors group-focus-visible:shadow-[0_0_0_3px_var(--accent-glow)]",
          checked ? "border-[var(--accent)] bg-[var(--accent)]" : "border-[var(--border-hover)] bg-[var(--surface-4)]"
        )}
      >
        <span
          className={cn(
            "h-4 w-4 rounded-full transition-transform",
            checked ? "translate-x-[18px] bg-[var(--on-accent)]" : "bg-[var(--text-tertiary)]"
          )}
        />
      </span>
    </button>
  );
}
