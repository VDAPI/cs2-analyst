"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Play } from "lucide-react";
import { GrenadeIcon, VerdictBar, VERDICT_TOKEN } from "@/components/maps/utility-icons";
import {
  MIN_JUDGED,
  throwerRoutes,
  wasteOf,
  type Repeat,
  type UtilityEvent,
  type UtilityTarget,
} from "@/components/maps/utility-targets";
import { replayHref } from "@/components/studio";
import { GRENADE_STYLE } from "@/lib/canvas/palette";
import { isWaste } from "@/lib/analysis/utility-verdict";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { clockText, effectText, money, replayTick, roundLabels } from "./throw-text";

/** Targets listed before "+n places". */
const SHOWN = 8;

const ROW = "grid grid-cols-[minmax(0,1fr)_4.5rem_3.75rem_3.5rem] items-center gap-x-3 px-3 sm:grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_3.75rem_3.75rem] sm:px-5";

interface TargetListProps {
  targets: UtilityTarget[];
  waste: boolean;
  selected: string | null;
  /** Picked on the map: its row comes first, right under the map on a phone. */
  pinned: boolean;
  onSelect: (key: string | null) => void;
  focus: readonly UtilityEvent[];
  onFocus: (e: UtilityEvent) => void;
}

export function TargetList({ targets, waste, selected, pinned, onSelect, focus, onFocus }: TargetListProps) {
  const t = useT();
  const [all, setAll] = useState(false);
  const useful = waste ? targets.filter((x) => wasteOf(x) > 0) : targets;
  const chosen = useful.find((x) => x.key === selected);
  const ordered = chosen && pinned ? [chosen, ...useful.filter((x) => x !== chosen)] : useful;
  const rows = all ? ordered : ordered.filter((x, i) => i < SHOWN || x === chosen);
  const rest = useful.length - rows.length;

  return (
    <>
      <div className={cn(ROW, "min-h-9 border-b border-[var(--border)] text-xs text-[var(--text-tertiary)]")}>
        <span>{t("grenadesView.target")}</span>
        <span />
        <span className="text-right">{t(waste ? "grenadesView.waste" : "grenadesView.worked")}</span>
        <span className="whitespace-nowrap text-right">{t(waste ? "grenadesView.cost" : "grenadesView.neutral")}</span>
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {rows.map((x) => (
          <TargetRow
            key={x.key}
            target={x}
            waste={waste}
            open={x.key === selected}
            onToggle={() => onSelect(x.key === selected ? null : x.key)}
            focus={focus}
            onFocus={onFocus}
          />
        ))}
      </ul>
      {(rest > 0 || all) && useful.length > SHOWN && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          aria-expanded={all}
          className="flex min-h-11 w-full items-center gap-2 border-t border-[var(--border)] px-3 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
        >
          <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform", all && "rotate-180")} />
          {all ? t("grenadesView.fewer") : t("grenadesView.otherPlaces", { n: rest })}
        </button>
      )}
    </>
  );
}

function TargetRow({
  target,
  waste,
  open,
  onToggle,
  focus,
  onFocus,
}: {
  target: UtilityTarget;
  waste: boolean;
  open: boolean;
  onToggle: () => void;
  focus: readonly UtilityEvent[];
  onFocus: (e: UtilityEvent) => void;
}) {
  const t = useT();
  const few = target.judged < MIN_JUDGED;
  const events = waste ? target.events.filter((e) => isWaste(e.verdict)) : target.events;
  return (
    <li className={cn(open && "relative bg-[var(--surface-2)] before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-[var(--accent)] before:content-['']")}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          ROW,
          "min-h-11 w-full text-left transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
        )}
      >
        <span className={cn("truncate font-display text-[15px] font-semibold", few && "text-[var(--text-secondary)]")}>
          {target.name ?? t("grenadesView.unnamed")}
        </span>
        {few ? <span /> : <VerdictBar worked={target.worked} wasted={target.wasted} team={target.team} waste={waste} />}
        <span className="text-right font-mono text-sm tabular-nums">
          {target.judged > 0 && (
            <>
              <b className={cn("font-semibold", few && "font-normal text-[var(--text-secondary)]")}>{waste ? wasteOf(target) : target.worked}</b>
              <span className="text-[var(--text-tertiary)]">/{target.judged}</span>
            </>
          )}
        </span>
        <span className="text-right font-mono text-sm tabular-nums text-[var(--text-secondary)]">
          {waste ? money(target.wasteCost) : target.neutral || ""}
        </span>
      </button>
      {open && (
        <ul className="pb-2">
          {throwerRoutes(events).map((r) => (
            <li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 sm:px-5">
              <span className="flex min-w-0 basis-full gap-2 text-sm @[27rem]/targets:basis-44">
                <b className="min-w-0 truncate font-medium">{r.player}</b>
                <span className="min-w-0 shrink-0 text-[var(--text-secondary)]">
                  {r.fromPlace ? t("grenadesView.from", { place: r.fromPlace }) : ""}
                </span>
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {r.events.map((e) => (
                  <ThrowChip key={e.id} event={e} active={focus.some((f) => f.id === e.id)} onFocus={onFocus} />
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** One grenade: what, which round, what it gave; opens the 2D replay at the throw. */
export function ThrowChip({ event: e, active, onFocus }: { event: UtilityEvent; active?: boolean; onFocus?: (e: UtilityEvent) => void }) {
  const t = useT();
  const locale = useLocale();
  const effect = effectText(e, t, locale);
  const moment = e.clock != null ? `R${e.round} ${clockText(e.clock)}` : `R${e.round}`;
  return (
    <Link
      href={replayHref({ matchId: e.matchId, round: e.round, tick: replayTick(e), player: e.steamId })}
      onPointerEnter={() => onFocus?.(e)}
      onFocus={() => onFocus?.(e)}
      aria-label={`${t("studio.openReplay", { moment })}. ${GRENADE_STYLE[e.type].label}, ${t(`grenadesView.${VERDICT_KEY[e.verdict]}`)}${effect ? `, ${effect}` : ""}`}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border bg-[var(--surface-1)] px-2 font-mono text-[13px] tabular-nums transition-colors hover:border-[var(--accent)] focus-visible:border-[var(--accent)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:px-2.5",
        active ? "border-[var(--text-primary)]" : "border-[var(--border)]"
      )}
    >
      <GrenadeIcon type={e.type} verdict={e.verdict} />
      <span className="text-[var(--text-primary)]">R{e.round}</span>
      {effect && <span className={cn("text-[var(--text-secondary)]", !/\d/.test(effect) && "font-sans")}>{effect}</span>}
      <Play aria-hidden className="h-3 w-3 fill-[var(--accent)] text-[var(--accent)]" />
    </Link>
  );
}

export const VERDICT_KEY = { worked: "worked", wasted: "wasted", team: "team", none: "neutral" } as const;

/** The same grenade thrown again and again: the plain result, and "to change" only when there are enough throws to say it. */
export function RepeatList({
  repeats,
  waste,
  lineupsHref,
  selected,
  onSelect,
}: {
  repeats: Repeat[];
  waste: boolean;
  /** Where to find another way to throw it. */
  lineupsHref: string;
  selected: string | null;
  onSelect: (r: Repeat) => void;
}) {
  const t = useT();
  const count = (x: { worked: number }, of: number) => (waste ? of - x.worked : x.worked);
  return (
    <ul className="divide-y divide-[var(--border)]">
      {repeats.map((r) => (
        <li
          key={r.key}
          className={cn(
            "flex flex-wrap items-center hover:bg-[var(--surface-2)]",
            r.key === selected && "relative bg-[var(--surface-2)] before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-[var(--accent)] before:content-['']"
          )}
        >
          <button
            type="button"
            aria-pressed={r.key === selected}
            onClick={() => onSelect(r)}
            className="flex min-h-14 min-w-0 flex-1 basis-72 items-center gap-3 px-3 py-2 text-left text-sm focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:pl-5"
          >
            <span className="flex w-[4.5rem] shrink-0 items-center justify-between font-mono text-2xl font-semibold tabular-nums">
              <span>
                {count(r, r.events.length)}
                <span className="text-[var(--text-tertiary)]">/{r.events.length}</span>
              </span>
              <GrenadeIcon type={r.type} />
              <span className="sr-only">{GRENADE_STYLE[r.type].label}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-[15px] font-semibold leading-snug">
                {r.fromPlace ?? "?"} → {r.place ?? t("grenadesView.unnamed")}
              </span>
              <span className="flex flex-wrap gap-x-2.5 text-[13px] text-[var(--text-secondary)]">
                <span className="min-w-0 max-w-full truncate">{r.players.join(", ")}</span>
                {r.total && (
                  <span className="font-mono tabular-nums">
                    {t("grenadesView.inMatches", { result: `${count(r.total, r.total.judged)}/${r.total.judged}`, n: r.total.matches })}
                  </span>
                )}
                <span className="basis-full font-mono @[27rem]/targets:basis-auto tabular-nums [word-spacing:-0.15em]">{roundLabels(r.events).join(" ")}</span>
              </span>
            </span>
          </button>
          {r.change && (
            <span className="flex grow items-center justify-between gap-3 pb-1.5 pl-24 pr-3 text-[13px] font-semibold text-[var(--warning)] @[27rem]/targets:grow-0 @[27rem]/targets:flex-col @[27rem]/targets:items-end @[27rem]/targets:gap-1 @[27rem]/targets:py-1.5 @[27rem]/targets:pl-0 @[27rem]/targets:pr-5">
              {t("grenadesView.toChange")}
              <Link
                href={lineupsHref}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border)] pl-3 pr-1.5 text-sm text-[var(--text-primary)] hover:border-[var(--border-hover)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
              >
                {t("grenadesView.practise")}
                <ChevronRight aria-hidden className="h-4 w-4 text-[var(--text-secondary)]" />
              </Link>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** ● 52 worked ● 54 empty ● 1 own team */
export function VerdictLegend({ worked, wasted, team, waste }: { worked: number; wasted: number; team: number; waste: boolean }) {
  const t = useT();
  const items = [
    { key: "worked", n: worked },
    { key: "wasted", n: wasted },
    { key: "team", n: team },
  ] as const;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-[var(--text-secondary)]">
      {items
        .filter((i) => !(waste && i.key === "worked"))
        .map((i) => (
          <span key={i.key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <i aria-hidden className="h-2 w-2 rounded-full" style={{ backgroundColor: VERDICT_TOKEN[i.key] }} />
            <b className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{i.n}</b>
            {t(`grenadesView.${i.key}`)}
          </span>
        ))}
    </span>
  );
}
