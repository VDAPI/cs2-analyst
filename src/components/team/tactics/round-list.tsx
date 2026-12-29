"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { SIDE_VAR } from "@/components/studio/tones";
import { clockText, tellingStep, type BoardSide } from "@/lib/team/board";
import { throwsOf } from "@/lib/team/board-time";
import type { PlayGroup, RoundLook, SourceMatch } from "@/lib/team/board-sources";
import type { BuyType } from "@/lib/studio/rounds";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { formatShortDate } from "@/lib/utils/formatters";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { BoardThumb } from "./board-thumb";
import { NadeCounts } from "./nade-counts";

const SIDES: BoardSide[] = ["T", "CT"];
const BUY_NAME: Record<BuyType, MessageKey> = { P: "studio.buyPistol", E: "studio.buyEco", S: "studio.buyForce", F: "studio.buyFull" };

interface Look {
  matchId: string;
  round: PlayGroup["rounds"][number];
}

/** Moving over a row of rounds asks for the one the pointer rests on, not for all of them. */
const REST_MS = 140;

/**
 * Matches with their rounds, and next to them the round under the pointer as a
 * small map, so nobody picks a number blind. A click makes the tactic; without
 * a pointer that can hover, a tap shows the round and "Utwórz" makes it.
 */
export function RoundList({ url, rival, matches, onPick }: { url: string; rival: string | null; matches: SourceMatch[]; onPick: (matchId: string, round: number) => void }) {
  const t = useT();
  const [look, setLook] = useState<Look | null>(null);
  const [looks, setLooks] = useState<Record<string, RoundLook | "failed">>({});
  const query = (q: Record<string, string>) => `${url}?${new URLSearchParams({ ...q, ...(rival ? { rival } : {}) })}`;
  const key = look && `${look.matchId}|${look.round.n}`;
  const shown = key ? looks[key] : undefined;
  const ask = look && !shown ? query({ match: look.matchId, round: String(look.round.n) }) : null;
  useEffect(() => {
    if (!key || !ask) return;
    const stop = new AbortController();
    const wait = setTimeout(() => {
      fetch(ask, { signal: stop.signal })
        .then((r) => (r.ok ? (r.json() as Promise<RoundLook>) : Promise.reject(new Error(String(r.status)))))
        .then((l) => setLooks((had) => ({ ...had, [key]: l })))
        .catch(() => !stop.signal.aborted && setLooks((had) => ({ ...had, [key]: "failed" })));
    }, REST_MS);
    return () => {
      clearTimeout(wait);
      stop.abort();
    };
  }, [ask, key]);
  const pick = (matchId: string, round: Look["round"]) => (window.matchMedia("(hover: hover)").matches ? onPick(matchId, round.n) : setLook({ matchId, round }));

  return (
    <div className="grid min-w-0 gap-x-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
          <span className="flex items-center gap-1.5">
            <i aria-hidden className="h-2.5 w-2.5 rounded-sm bg-[var(--accent-2)]" />
            {t("studio.won")}
          </span>
          {(["P", "E", "S"] as const).map((buy) => (
            <span key={buy}>
              <b className="mr-1 font-mono font-semibold text-[var(--text-primary)]">{buy}</b>
              {t(BUY_NAME[buy])}
            </span>
          ))}
        </p>
        <ul className="divide-y divide-[var(--border)]">
          {matches.map((m) => (
            <RoundPicker
              key={m.id}
              match={m}
              first={m === matches[0]}
              plays={query({ match: m.id })}
              looked={look?.matchId === m.id ? look.round.n : null}
              onLook={(round) => setLook({ matchId: m.id, round })}
              // Something to see at once, but on a phone only what was tapped: the map takes room there.
              onRead={(round) => window.matchMedia("(min-width: 1024px)").matches && setLook((had) => had ?? { matchId: m.id, round })}
              onPick={(round) => pick(m.id, round)}
            />
          ))}
        </ul>
      </div>
      {look && (
        <aside
          aria-live="polite"
          className="sticky bottom-0 -mx-4 -mb-4 grid grid-cols-[minmax(0,1fr)_112px] gap-x-3 gap-y-2 border-t border-[var(--border-hover)] bg-[var(--surface-2)] p-3 max-lg:z-[1] sm:-mx-5 sm:-mb-5 sm:px-5 lg:top-0 lg:mx-0 lg:mb-0 lg:grid-cols-1 lg:content-start lg:self-start lg:border-0 lg:bg-transparent lg:p-0"
        >
          <div className="grid aspect-[16/10] w-full place-items-center overflow-hidden rounded-md border border-[var(--border)] bg-[var(--canvas)] text-sm text-[var(--text-secondary)] max-lg:max-w-[340px] [&>svg:not(.animate-spin)]:h-full">
            {shown === "failed" ? t("teamTactics.noPositions") : shown ? <BoardThumb map={shown.map} steps={shown.steps} side={shown.side} sites={shown.sites} /> : <Loader2 className="h-5 w-5 animate-spin" aria-label={t("teamTactics.loading")} />}
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 text-[13px] leading-5 text-[var(--text-secondary)]">
            <b className="text-sm font-semibold leading-5 text-[var(--text-primary)] max-lg:line-clamp-2">{shown && shown !== "failed" ? shown.name : " "}</b>
            <span>
              <span className="font-mono tabular-nums">R{look.round.n}</span> <span className={cn(look.round.won && "text-[var(--accent-2)]")}>{t(look.round.won ? "teamTactics.won" : "teamTactics.lost")}</span>
              <span className="max-lg:hidden"> · {t(BUY_NAME[look.round.buy])}</span>
            </span>
            {shown && shown !== "failed" && <LookFacts look={shown} />}
            {shown !== "failed" && (
              <Button size="sm" onClick={() => onPick(look.matchId, look.round.n)} className="mt-auto w-full pointer-coarse:h-11 lg:mt-2 lg:h-9">
                <Plus className="h-4 w-4" aria-hidden />
                {t("teamTactics.create")}
              </Button>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}

function LookFacts({ look }: { look: RoundLook }) {
  const at = tellingStep(look.steps, look.side);
  const { clock, name } = look.steps[at];
  return (
    <span className="flex flex-wrap gap-x-3 max-lg:hidden">
      <NadeCounts nades={look.steps.flatMap((_, i) => throwsOf(look.steps, i))} />
      {clock != null && (
        <span>
          <span className="font-mono tabular-nums">{clockText(clock)}</span> {name.toLowerCase()}
        </span>
      )}
    </span>
  );
}

/** A match and, once opened, its rounds by what was played: lime when won, the buy under it. */
function RoundPicker({
  match: m,
  first,
  plays: url,
  looked,
  onLook,
  onRead,
  onPick,
}: {
  match: SourceMatch;
  /** Opens by itself. */
  first: boolean;
  plays: string;
  /** The round on the small map, when it is one of these. */
  looked: number | null;
  onLook: (round: Look["round"]) => void;
  /** The rounds are there; this is the first one worth a look. */
  onRead: (round: Look["round"]) => void;
  onPick: (round: Look["round"]) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(first);
  const [plays, setPlays] = useState<PlayGroup[] | "failed" | null>(null);
  const waiting = open && !Array.isArray(plays);
  const read = useRef(onRead);
  read.current = onRead;
  useEffect(() => {
    if (!waiting) return;
    const stop = new AbortController();
    fetch(url, { signal: stop.signal })
      .then((r) => (r.ok ? (r.json() as Promise<{ plays: PlayGroup[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((r) => {
        setPlays(r.plays);
        const best = r.plays.find((g) => g.side === "T") ?? r.plays[0];
        if (best) read.current(best.rounds.find((x) => x.won) ?? best.rounds[0]);
      })
      .catch(() => !stop.signal.aborted && setPlays("failed"));
    return () => stop.abort();
  }, [url, waiting]);

  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-12 w-full min-w-0 items-center gap-2 rounded text-left text-sm focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none">
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform", !open && "-rotate-90")} aria-hidden />
        <b className="font-semibold">{mapDisplayName(m.map)}</b>
        <span className={cn("font-mono tabular-nums", m.score[0] > m.score[1] && "text-[var(--accent-2)]")}>{m.score.join(":")}</span>
        {m.rival && <span className="truncate text-[var(--text-secondary)]">{t("teamTactics.vs", { name: m.rival })}</span>}
        <span className="ml-auto shrink-0 text-[13px] text-[var(--text-tertiary)]">{formatShortDate(m.date)}</span>
      </button>
      {open &&
        (Array.isArray(plays) ? (
          <div className="grid gap-4 pb-4">
            {SIDES.map((side) => {
              const own = plays.filter((g) => g.side === side);
              if (own.length === 0) return null;
              return (
                <section key={side} aria-label={side} className="grid grid-cols-[28px_minmax(0,1fr)] sm:grid-cols-[36px_minmax(0,1fr)]">
                  <b className="pt-2 font-mono text-base leading-6" style={{ color: SIDE_VAR[side] }}>
                    {side}
                  </b>
                  <ul className="min-w-0 divide-y divide-[var(--border)]">
                    {own.map((g) => (
                      <li key={g.key} className="grid min-w-0 items-center gap-x-3 gap-y-1.5 py-2 sm:grid-cols-[minmax(0,210px)_minmax(0,1fr)]">
                        <p className="flex min-w-0 items-baseline gap-2 text-sm leading-5">
                          <span className="min-w-0 text-[var(--text-primary)]">{g.name}</span>
                          {g.rounds.length > 1 && (
                            <span className="shrink-0 font-mono text-[13px] tabular-nums text-[var(--text-secondary)]" title={t("studio.won")}>
                              {g.rounds.filter((r) => r.won).length}/{g.rounds.length}
                            </span>
                          )}
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {g.rounds.map((r) => (
                            <button
                              key={r.n}
                              type="button"
                              onClick={() => onPick(r)}
                              onPointerEnter={(e) => e.pointerType === "mouse" && onLook(r)}
                              onFocus={(e) => e.currentTarget.matches(":focus-visible") && onLook(r)}
                              aria-label={[t("teamTactics.roundLabel", { n: r.n, side, result: t(r.won ? "teamTactics.won" : "teamTactics.lost") }), t(BUY_NAME[r.buy])].join(", ")}
                              className={cn(
                                "h-10 w-10 rounded-md font-mono text-sm font-semibold leading-[18px] tabular-nums focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11",
                                r.won ? "bg-[var(--accent-2)] text-[var(--on-accent)] hover:bg-[var(--accent-2-hover)]" : "bg-[var(--surface-3)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]",
                                looked === r.n && "outline-2 outline-offset-1 outline-[var(--text-primary)]"
                              )}
                            >
                              {r.n}
                              {/* A full buy is the rule; what is not is worth a letter. */}
                              {r.buy !== "F" && <span className="block text-xs font-medium leading-[14px]">{r.buy}</span>}
                            </button>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        ) : (
          <p className="flex min-h-16 items-center justify-center gap-2 pb-3 text-sm text-[var(--text-secondary)]">
            {plays === "failed" ? t("common.error") : <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t("teamTactics.loading")}</>}
          </p>
        ))}
    </li>
  );
}
