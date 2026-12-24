"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, Info, Skull, Target, X } from "lucide-react";
import { AlertBadge } from "@/components/replay/timeline/alert-badge";
import type { FindingValue } from "@/lib/findings/detect";
import type { FindingView } from "@/lib/findings/view";
import { useLocale, useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import { listedMoments, shownCritical, type Moment } from "@/lib/replay/round-state";
import { TICK_RATE } from "@/lib/replay/types";
import { hasLineupPractice } from "@/lib/training/lineup-trainer";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { PlayerToken } from "./player-token";
import { useReplayScreen } from "./replay-context";
import { focusRing, severityFill } from "./styles";

/** A row lights up this close to its moment. */
const NEAR_TICKS = 2 * TICK_RATE;
/** A list this short is read whole: no filter. */
const SHORT_LIST = 6;

export interface MistakeRow extends Moment {
  /** Serious moments of this player in the round, when the row stands for all of them. */
  count: number;
}

/**
 * One row per moment. A selected player: everything they did. Nobody: our
 * team's serious mistakes (or all of them), for a foreign match the worst one
 * of every player.
 */
export function useMistakeRows(all: boolean): MistakeRow[] {
  const { roundFindings, state, viewer } = useReplayScreen();
  const selected = useReplayPlayer((s) => s.selected);
  return useMemo(() => {
    const own = viewer.ownSteamIds;
    const rows = listedMoments(roundFindings, state?.kills ?? [], own, selected).map((m) => ({ ...m, count: 1 }));
    if (selected || all) return rows;
    const serious = rows.filter((m) => m.top.severity === "high");
    if (own.length > 0) return serious;
    const byPlayer = new Map<string, MistakeRow>();
    for (const m of serious) {
      const seen = byPlayer.get(m.top.steamId);
      // The one that ended in a death stands for the player.
      if (!seen) byPlayer.set(m.top.steamId, m);
      else byPlayer.set(m.top.steamId, { ...(m.death && !seen.death ? m : seen), count: seen.count + 1 });
    }
    return [...byPlayer.values()].sort((a, b) => a.top.tick - b.top.tick);
  }, [roundFindings, state, viewer.ownSteamIds, selected, all]);
}

const header = "flex shrink-0 items-center px-0.5 pb-1 pt-1.5";

export function ReportLink() {
  const t = useT();
  const { matchId } = useReplayScreen();
  const selected = useReplayPlayer((s) => s.selected);
  return (
    <Link
      href={`/report/${matchId}${selected ? `?player=${selected}` : ""}`}
      className={cn("flex h-10 shrink-0 items-center rounded-lg px-1.5 text-[13px] font-medium text-[var(--accent-hover)] hover:underline", focusRing)}
    >
      {t("replay2d.player.report")}
      <ChevronRight className="h-3.5 w-3.5" aria-hidden />
    </Link>
  );
}

/** `withReport` (phone): the way to the report ends the list. */
export function MistakeList({ withReport }: { withReport?: boolean }) {
  const t = useT();
  const { roster, goToFinding, state } = useReplayScreen();
  const [all, setAll] = useState(true);
  const every = useMistakeRows(true);
  const serious = useMistakeRows(false);
  const selected = useReplayPlayer((s) => s.selected);
  const filter = !selected && every.length > SHORT_LIST && serious.length > 0 && serious.length < every.length;
  const rows = filter && !all ? serious : every;
  const activeId = useReplayPlayer((s) => s.activeFindingId);
  const [openId, setOpenId] = useState<string | null>(null);

  // A mark on the timeline can stand for a mistake the filter leaves out.
  const [picked, setPicked] = useState(activeId);
  if (picked !== activeId) {
    setPicked(activeId);
    if (!all && !serious.some((m) => m.items.some((f) => f.id === activeId))) setAll(true);
  }

  // The row at the playhead: the picked one while it's near, else the nearest.
  const nowId = useReplayPlayer((s) => {
    let best: MistakeRow | null = null;
    for (const m of rows) {
      const d = Math.abs(m.top.tick - s.tick);
      if (d > NEAR_TICKS + 1) continue;
      if (m.items.some((f) => f.id === activeId)) return m.top.id;
      if (!best || d < Math.abs(best.top.tick - s.tick)) best = m;
    }
    return best?.top.id ?? null;
  });

  // Keep that row in sight, without moving the page.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = list.current;
    const row = el?.querySelector<HTMLElement>("[aria-current]");
    if (!el || !row) return;
    const top = row.offsetTop;
    // An open advice can be taller than the list: start it at the top.
    if (top < el.scrollTop || row.offsetHeight > el.clientHeight) el.scrollTop = top;
    else if (top + row.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = top + row.offsetHeight - el.clientHeight;
  }, [nowId, openId]);

  // The ones the timeline marks with "!" carry it here too.
  const critical = useMemo(() => new Set(state ? [...shownCritical(state.critical, selected).values()].map((f) => f.id) : []), [state, selected]);

  const who = selected ? roster.get(selected) : null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {who ? (
        <div className={header}>
          <button
            type="button"
            onClick={() => useReplayPlayer.getState().setSelected(null)}
            aria-label={t("replay2d.player.clearPlayer", { name: who.name })}
            className={cn("flex h-9 min-w-0 items-center gap-1.5 rounded-full bg-[var(--surface-2)] pl-1.5 pr-2.5 text-[13px] hover:bg-[var(--surface-3)] max-lg:h-10", focusRing)}
          >
            <PlayerToken slot={who.slot} side={who.side} />
            <span className="truncate">{who.name}</span>
            <X className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
          </button>
        </div>
      ) : filter ? (
        <div className={header}>
          <div role="radiogroup" aria-label={t("replay2d.player.mistakes")} className="flex rounded-lg bg-[var(--surface-2)] p-0.5">
            {[true, false].map((v) => (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={all === v}
                onClick={() => setAll(v)}
                className={cn("h-8 rounded-md px-2.5 text-xs max-lg:h-9", focusRing, all === v ? "bg-[var(--surface-4)]" : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]")}
              >
                {t(v ? "replay2d.player.allMistakes" : "replay2d.player.serious")}
                <span className="ml-1 font-mono">{(v ? every : serious).length}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="h-1.5 shrink-0" />
      )}
      {rows.length === 0 ? (
        <div className="flex items-center justify-between gap-2">
          <p className="px-1.5 py-2 text-[13px] text-[var(--text-tertiary)]">{t("replay2d.player.noMistakes")}</p>
          {withReport && <ReportLink />}
        </div>
      ) : (
        <ul ref={list} className="relative min-h-0 flex-1 overflow-y-auto">
          {rows.map((m) => {
            const now = m.top.id === nowId;
            const open = now && m.top.id === openId;
            const player = who ? null : roster.get(m.top.steamId);
            const main = m.top.values[0];
            const alert = m.items.some((f) => critical.has(f.id));
            return (
              <li key={m.top.id} aria-current={now ? "true" : undefined} className={cn("rounded-lg", now && "bg-[var(--surface-3)]")}>
                <div className="flex items-center">
                  <button
                    type="button"
                    onClick={() => goToFinding(m.top)}
                    className={cn("flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[13px] max-lg:min-h-11 max-lg:text-sm", focusRing, !now && "hover:bg-[var(--surface-2)]")}
                  >
                    <MomentClock tick={m.top.tick} strong={now} />
                    {player ? <PlayerToken slot={player.slot} side={player.side} /> : null}
                    <span className="grid w-[13px] shrink-0 place-items-center">
                      {alert ? <AlertBadge size={13} /> : <span aria-hidden className={cn("h-[7px] w-[7px] rotate-45 rounded-[2px]", severityFill[m.top.severity])} />}
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      {m.top.label}
                      {player && <span className="sr-only">, {player.name}</span>}
                      {alert && <span className="sr-only">, {t("replay2d.player.died")}</span>}
                    </span>
                    {now && !open && main ? (
                      <span className="shrink-0 text-xs">
                        <Value v={main} />
                      </span>
                    ) : (
                      <span className="flex shrink-0 items-center gap-1">
                        {m.death && !alert && <Skull className="h-3.5 w-3.5 text-[var(--mistake)]" aria-label={t("replay2d.player.died")} />}
                        {m.count > 1 ? (
                          <span className="font-mono text-xs text-[var(--text-tertiary)]">{m.count}</span>
                        ) : (
                          m.items.length > 1 && <span className="font-mono text-xs text-[var(--text-tertiary)]">+{m.items.length - 1}</span>
                        )}
                      </span>
                    )}
                  </button>
                  {now && (
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={t("replay2d.player.advice")}
                      title={t("replay2d.player.advice")}
                      onClick={() => setOpenId(open ? null : m.top.id)}
                      className={cn("flex h-9 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--accent-hover)] max-lg:h-11 max-lg:w-11", focusRing)}
                    >
                      <Info className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
                {open && <Advice moment={m} />}
              </li>
            );
          })}
          {withReport && (
            <li className="flex justify-end">
              <ReportLink />
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function MomentClock({ tick, strong }: { tick: number; strong: boolean }) {
  const clock = useReplayPlayer((s) => (s.round ? clockAt(s.round, tick) : ""));
  return <span className={cn("shrink-0 font-mono text-[13px]", strong ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>{clock}</span>;
}

function Value({ v }: { v: FindingValue }) {
  const comma = useLocale() === "pl";
  const n = comma ? String(v.value).replace(".", ",") : String(v.value);
  return (
    <>
      <span className="font-mono">{n}</span>
      {v.unit === "" || v.unit === "°" ? v.unit : ` ${v.unit}`}
    </>
  );
}

function Advice({ moment }: { moment: Moment }) {
  // What named the row first, then the rest of the same moment.
  const items = [moment.top, ...moment.items.filter((f) => f !== moment.top)];
  return (
    <div className="space-y-2.5 px-2.5 pb-2.5 text-[13px] leading-snug max-lg:text-sm">
      {items.map((f, i) => (
        <AdviceItem key={f.id} f={f} titled={i > 0} />
      ))}
    </div>
  );
}

function AdviceItem({ f, titled }: { f: FindingView; titled: boolean }) {
  const t = useT();
  return (
    <div className={cn(titled && "border-t border-[var(--border)] pt-2")}>
      {titled && (
        <p className="mb-0.5 flex items-center gap-2 font-medium">
          <span aria-hidden className={cn("h-[7px] w-[7px] rotate-45 rounded-[2px]", severityFill[f.severity])} />
          {f.label}
        </p>
      )}
      {f.values.length > 0 && (
        <p className="mb-1 flex flex-wrap gap-x-3 text-xs text-[var(--text-tertiary)]">
          {f.values.map((v) => (
            <span key={v.label}>
              {v.label}{" "}
              <span className="text-[var(--text-primary)]">
                <Value v={v} />
              </span>
            </span>
          ))}
        </p>
      )}
      <p>{f.advice}</p>
      {hasLineupPractice(f.type) && (
        <Link
          href={`/lineups?finding=${encodeURIComponent(f.id)}`}
          className={cn("mt-2 flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-active)] font-medium text-[var(--accent-hover)] hover:bg-[var(--accent-muted)]", focusRing)}
        >
          <Target className="h-4 w-4" aria-hidden />
          {t("lineups.practiceButton")}
        </Link>
      )}
    </div>
  );
}
