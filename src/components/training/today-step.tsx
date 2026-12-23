"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronDown, Dumbbell, ExternalLink, Eye, Gamepad2, Upload } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import type { RoutineItem } from "@/lib/training/routine";
import { cn } from "@/lib/utils/cn";
import { CATEGORY_ICON } from "./today-icons";
import { TodayMoment } from "./today-moment";

/** One width for every step, so the numbers stay in line; wide enough for "Workshop" from 720 px. */
const EXIT =
  "mr-1 flex w-11 shrink-0 items-center justify-center gap-2 text-[13px] font-medium @[45rem]/studio:w-[112px] @[45rem]/studio:justify-end @[45rem]/studio:pr-2.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:mr-3";

/** The texts of a done day step back; its buttons stay as they were. */
const DIM = "group-data-[done=true]/day:opacity-60";

/** One step of the day: what, what for, the number to hit. The row opens the "how"; the button beside it leads to the place. */
export function TodayStep({
  item,
  href,
  momentsLabel,
  children,
}: {
  item: RoutineItem;
  href: string | null;
  /** Set on the day's own step: its mistakes show right away under this name. */
  momentsLabel: string | null;
  /** Extra content of the "how". */
  children?: React.ReactNode;
}) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const minutes = t("trening.dzis.min", { n: item.minutes });
  const Icon = item.kind === "match" ? Gamepad2 : item.kind === "review" ? Eye : (item.category && CATEGORY_ICON[item.category]) || Dumbbell;
  const moments = momentsLabel ? item.moments : [];
  // A replay step's way out is the row of its moments.
  const exit = item.place === "replay" && moments.length > 0 ? null : href;

  return (
    <>
      <div className="flex min-w-0 items-stretch transition-colors hover:bg-[var(--surface-2)]">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls={id}
          className="group/row grid min-h-16 min-w-0 flex-1 grid-cols-[36px_minmax(0,1fr)_20px] items-center gap-x-3 py-2.5 pl-3 text-left focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:pl-5 @[45rem]/studio:grid-cols-[36px_minmax(0,1fr)_auto_56px_20px]"
        >
          <span className="grid h-9 w-9 place-items-center rounded-md bg-[var(--surface-3)] text-[var(--text-secondary)] group-hover/row:text-[var(--text-primary)]">
            <Icon className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <span className={cn("min-w-0", DIM)}>
            <span className="block break-words font-semibold leading-snug text-[var(--text-primary)]">{item.name}</span>
            <span className="block text-[13px] text-[var(--text-secondary)]">
              {item.purpose}
              <span className="@[45rem]/studio:hidden">
                {" · "}
                <span className="whitespace-nowrap font-mono">{minutes}</span>
              </span>
            </span>
            <Goal className="mt-0.5 block @[45rem]/studio:hidden">{item.goal}</Goal>
          </span>
          <Goal className={cn("hidden whitespace-nowrap @[45rem]/studio:block", DIM)}>{item.goal}</Goal>
          <span className={cn("hidden whitespace-nowrap text-right font-mono text-[13px] text-[var(--text-secondary)] @[45rem]/studio:block", DIM)}>{minutes}</span>
          <ChevronDown
            className={cn("h-5 w-5 text-[var(--text-secondary)] transition-transform duration-150 group-hover/row:text-[var(--text-primary)]", open && "rotate-180")}
            aria-hidden
          />
        </button>
        {exit ? (
          <Exit href={exit} label={t("trening.dzis.open", { place: t(`trening.dzis.place.${item.place}` as MessageKey), name: item.name })} />
        ) : (
          <span className={EXIT} aria-hidden />
        )}
      </div>
      {moments.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-5 gap-y-2 pb-3 pl-[60px] pr-4 text-[13px] text-[var(--text-secondary)] sm:pl-[68px]">
          <span className={cn("basis-full @[45rem]/studio:basis-auto", DIM)}>{momentsLabel}</span>
          {moments.map((e) => (
            <TodayMoment key={e.id} moment={e} />
          ))}
        </p>
      )}
      <div id={id} hidden={!open} className="space-y-2 pb-4 pl-[60px] pr-4 text-sm text-[var(--text-secondary)] sm:pl-[68px]">
        {item.workshop && <p className={cn("font-semibold text-[var(--text-primary)]", DIM)}>{item.workshop}</p>}
        <p className={DIM}>{item.how}</p>
        {item.check && <p className={DIM}>{item.check}</p>}
        {children}
      </div>
    </>
  );
}

function Exit({ href, label }: { href: string; label: string }) {
  const t = useT();
  if (href.startsWith("http")) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className={EXIT}>
        <span className="hidden @[45rem]/studio:inline">{t("trening.dzis.place.workshop")}</span>
        <ExternalLink className="h-[18px] w-[18px] shrink-0" aria-hidden />
      </a>
    );
  }
  const Icon = href === "/upload" ? Upload : ArrowRight;
  return (
    <Link href={href} aria-label={label} className={EXIT}>
      <Icon className="h-[18px] w-[18px]" aria-hidden />
    </Link>
  );
}

function Goal({ children, className }: { children: string; className?: string }) {
  return <span className={cn("font-mono text-sm font-semibold text-[var(--text-primary)]", className)}>{children}</span>;
}
