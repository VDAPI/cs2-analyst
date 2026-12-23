"use client";

import { useEffect, useId, useRef } from "react";
import { ChevronDown } from "lucide-react";
import { InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { useKeptState } from "./kept-state";

const ICON_TONE = {
  neutral: "bg-[var(--surface-3)] text-[var(--text-secondary)]",
  accent: "bg-[var(--accent-muted)] text-[var(--accent)]",
  faceit: "bg-[var(--faceit-muted)] text-[var(--faceit)]",
};

interface SettingsRowProps {
  /** Anchor for links from elsewhere (/settings#discord): arriving there unfolds the row. */
  id?: string;
  icon: React.ReactNode;
  tone?: keyof typeof ICON_TONE;
  title: string;
  status?: React.ReactNode;
  /** A short explanation behind an (i) button. */
  info?: React.ReactNode;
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
  const [open, setOpen] = useKeptState(`open.${title}`, openWhen);

  const wasOpenWhen = useRef(openWhen);
  useEffect(() => {
    if (openWhen && !wasOpenWhen.current) setOpen(true);
    wasOpenWhen.current = openWhen;
  }, [openWhen, setOpen]);

  // The anchor is used up on arrival, so folding the section and opening it
  // again doesn't jump back here.
  useEffect(() => {
    if (!id || window.location.hash !== `#${id}`) return;
    setOpen(true);
    ref.current?.scrollIntoView({ block: "start" });
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, [id, setOpen]);

  return (
    <div id={id} ref={ref} className="scroll-mt-4">
      <div className="relative flex min-h-[60px] items-center gap-3 px-3 py-2 sm:px-5">
        <span className={cn("grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[10px]", ICON_TONE[tone])} aria-hidden>
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 sm:gap-x-3">
          <div className="flex min-w-0 items-center text-sm font-semibold text-[var(--text-primary)]">
            {title}
            {info && (
              <InfoPopover label={t("settings.infoAbout", { name: title })} className="z-10 ml-1.5">
                {info}
              </InfoPopover>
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
      {note && <div className="px-3 pb-3 text-[13px] text-[var(--text-secondary)] sm:pl-[70px] sm:pr-5">{note}</div>}
      {panel && (
        <div id={panelId} hidden={!open} className="border-t border-[var(--border)] bg-[var(--surface-2)] px-3 py-3 sm:pl-[70px] sm:pr-5">
          {panel}
        </div>
      )}
    </div>
  );
}

const DOT_TONE = {
  off: "text-[var(--text-tertiary)]",
  on: "text-[var(--good)]",
  warning: "text-[var(--warning)]",
};

/** Dot and word: green when on, hollow when not, orange when something is missing. */
export function StatusDot({ tone = "off", children }: { tone?: keyof typeof DOT_TONE; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5 text-[13px]", DOT_TONE[tone])}>
      <span
        aria-hidden
        className={cn("h-2 w-2 shrink-0 rounded-full border-[1.5px] border-current", tone === "on" && "bg-current")}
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
