"use client";

import Link from "next/link";
import { X } from "lucide-react";
import type { LineHalf, LineRound } from "@/lib/findings/round-line";
import { pluralForm } from "@/lib/i18n/translate";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

/** Kills drawn one by one; an ace is five. */
const MAX_PIPS = 5;

interface RoundLineProps {
  halves: LineHalf[];
  /** Rounds of the cause picked in the list. */
  marked: Set<number>;
  /** Red for a mistake, violet for a plain fact. */
  markTone: "mistake" | "accent";
  /** The round on the big clip. */
  current: number | null;
  onOpen: (round: LineRound) => void;
  /** Points at a round; null when the pointer leaves. */
  onPoint: (round: LineRound | null) => void;
  /** Replay of a round without a clip; null on public views. */
  replayOf: ((round: number) => string) | null;
}

/**
 * The match in one line: kills stand on the round, the round itself is lime
 * when won, the death hangs under it, red when a mistake led to it. One row
 * from 704 px of screen width, rows of 12 below.
 */
export function RoundLine({ halves, marked, markTone, current, onOpen, onPoint, replayOf }: RoundLineProps) {
  const t = useT();
  const locale = useLocale();
  return (
    <div
      role="group"
      aria-label={t("raport.gora.line.title")}
      className="flex flex-wrap gap-y-1.5 px-2 pb-2 pt-1 sm:px-4 @[44rem]/studio:flex-nowrap @[44rem]/studio:pb-2.5 @[44rem]/studio:pt-2 @[44rem]/studio:gap-x-3"
    >
      {halves.map((half) => (
        <div
          key={half.key}
          style={{ "--n": half.rounds.length } as React.CSSProperties}
          className="min-w-0 w-[calc(var(--n)/12*100%)] @[44rem]/studio:w-auto @[44rem]/studio:min-w-[46px] @[44rem]/studio:[flex:var(--n)]"
        >
          <p
            className="mx-[1.5px] flex h-[18px] items-start gap-1.5 whitespace-nowrap border-b-2 font-mono text-xs font-semibold leading-none tabular-nums"
            style={{ borderColor: half.side === "CT" ? "var(--ct-blue)" : "var(--t-gold)" }}
          >
            <span style={{ color: half.side === "CT" ? "var(--ct-blue)" : "var(--t-gold)" }}>{half.side}</span>
            <span className="text-[var(--text-secondary)]">
              {half.won}:{half.lost}
            </span>
          </p>
          <div className="flex">
            {half.rounds.map((r) => (
              <Cell
                key={r.nr}
                round={r}
                band={marked.has(r.nr) ? markTone : null}
                current={current === r.nr}
                label={[
                  t(r.won ? "studio.roundWon" : "studio.roundLost", { nr: r.nr }),
                  r.kills > 0 && `${r.kills} ${t(`raport.gora.line.kills.${pluralForm(locale, r.kills)}`)}`,
                  r.died && t("raport.gora.death"),
                  r.costly && t("raport.gora.costly.one"),
                ]
                  .filter(Boolean)
                  .join(", ")}
                onOpen={onOpen}
                onPoint={onPoint}
                href={replayOf?.(r.nr) ?? null}
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Cell({
  round: r,
  band,
  current,
  label,
  onOpen,
  onPoint,
  href,
}: {
  round: LineRound;
  band: RoundLineProps["markTone"] | null;
  current: boolean;
  label: string;
  onOpen: (round: LineRound) => void;
  onPoint: (round: LineRound | null) => void;
  href: string | null;
}) {
  const replay = useT()("raport.gora.replay");
  const body = (
    <>
      <span aria-hidden className="flex h-[22px] flex-col-reverse items-center gap-[1.5px] @[44rem]/studio:h-[34px] @[44rem]/studio:gap-0.5">
        {Array.from({ length: Math.min(MAX_PIPS, r.kills) }, (_, i) => (
          <i key={i} className="h-[3px] w-2/3 shrink-0 rounded-[1px] bg-[var(--text-primary)] @[44rem]/studio:h-[5px]" />
        ))}
      </span>
      <span
        className={cn(
          "grid h-[26px] w-full place-items-center rounded font-mono text-xs font-semibold tabular-nums transition-shadow duration-150 @[60rem]/studio:text-[13px]",
          r.won ? "bg-[var(--accent-2)] text-[var(--on-accent)]" : "bg-[var(--surface-3)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)]",
          current
            ? "outline outline-2 outline-offset-1 outline-[var(--text-primary)]"
            : (r.clip || href) && "group-hover/rd:shadow-[0_0_0_2px_var(--text-secondary)] group-focus-visible/rd:shadow-[0_0_0_2px_var(--accent)]"
        )}
      >
        {r.nr}
      </span>
      <span aria-hidden className="grid h-[18px] place-items-center">
        {(r.died || r.costly) && (
          <span
            className={cn(
              "grid h-4 w-4 place-items-center rounded-full",
              r.costly ? "bg-[var(--mistake)] text-[var(--on-accent)]" : "bg-[var(--surface-3)] text-[var(--text-secondary)]"
            )}
          >
            {r.died ? <X className="h-3 w-3" strokeWidth={3} /> : <b className="font-mono text-xs leading-none">!</b>}
          </span>
        )}
      </span>
    </>
  );
  const className = cn(
    "group/rd flex min-w-0 flex-1 flex-col gap-[3px] rounded-md px-[1.5px] pt-1 transition-colors duration-150 focus-visible:outline-none",
    band === "mistake" && "bg-[color-mix(in_srgb,var(--mistake)_18%,transparent)]",
    band === "accent" && "bg-[color-mix(in_srgb,var(--accent)_22%,transparent)]"
  );
  const point = {
    onPointerEnter: (e: React.PointerEvent) => e.pointerType === "mouse" && onPoint(r),
    onPointerLeave: () => onPoint(null),
    onFocus: () => onPoint(r),
    onBlur: () => onPoint(null),
  };
  if (r.clip) {
    return (
      <button type="button" onClick={() => onOpen(r)} aria-label={label} title={label} aria-current={current || undefined} className={className} {...point}>
        {body}
      </button>
    );
  }
  if (href) {
    return (
      <Link href={href} prefetch={false} aria-label={`${label}, ${replay}`} title={label} className={className} {...point}>
        {body}
      </Link>
    );
  }
  return (
    <span role="img" aria-label={label} title={label} className={className}>
      {body}
    </span>
  );
}

/** Key to the line, on one row. */
export function RoundLineLegend({ costly, className }: { costly: boolean; className?: string }) {
  const t = useT();
  const items: Array<[string, React.ReactNode]> = [
    [t("studio.won"), <i key="w" className="block h-3 w-3 rounded-[3px] bg-[var(--accent-2)]" />],
    [t("raport.gora.line.kill"), <i key="k" className="block h-[5px] w-3.5 rounded-[1px] bg-[var(--text-primary)]" />],
    [
      t("raport.gora.death"),
      <i key="d" className="grid h-3.5 w-3.5 place-items-center rounded-full bg-[var(--surface-3)] text-[var(--text-secondary)]">
        <X className="h-2.5 w-2.5" strokeWidth={3} />
      </i>,
    ],
  ];
  if (costly) items.push([t("raport.gora.line.costly"), <i key="c" className="block h-3.5 w-3.5 rounded-full bg-[var(--mistake)]" />]);
  return (
    <ul className={cn("flex items-center gap-2.5 whitespace-nowrap sm:gap-3.5 text-xs text-[var(--text-secondary)]", className)}>
      {items.map(([label, icon]) => (
        <li key={label} className="flex items-center gap-1 sm:gap-1.5">
          <span aria-hidden>{icon}</span>
          {label}
        </li>
      ))}
    </ul>
  );
}
