"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, FileText, Play, X } from "lucide-react";
import { MapThumb } from "@/components/match";
import { RoundLineLegend } from "@/components/match/round-line";
import { Panel, replayHref } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/translate";
import type { Side } from "@/lib/match/compare";
import type { DuoFact, DuoFactKey, DuoHalf, DuoLine, DuoRound } from "@/lib/match/duo";
import { cn } from "@/lib/utils/cn";
import { PLAYER_COLORS } from "../../../player-colors";

const FOCUS = "focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]";
/** Matches whose rounds are open from the start. */
const OPEN_MATCHES = 2;
const MAX_PIPS = 5;

const colorOf = (side: Side) => PLAYER_COLORS[side === "a" ? "p1" : "p2"];

export interface DuoPerson {
  steamId: string;
  name: string;
}

export interface DuoDuel {
  round: number;
  tick: number;
  clock: string | null;
  weapon: string;
  headshot: boolean;
  winner: Side;
}

export interface DuoMatch {
  id: string;
  map: string;
  mapName: string;
  date: string;
  score: { own: number; opp: number };
  opponents: boolean;
  rating: { a: string; b: string };
  /** Null for older matches: one line with a link to the report. */
  halves: DuoHalf[] | null;
  duels: DuoDuel[];
}

interface Props {
  /** Panel id. */
  id: string;
  matches: DuoMatch[];
  a: DuoPerson;
  b: DuoPerson;
  facts: DuoFact[];
  /** The fact marked at the start. */
  initial: DuoFactKey | null;
}

/**
 * The rounds both players played, one above the other on one axis: the first
 * player's kills rise from the round, the second one's hang under it. Pressing
 * a fact marks the rounds it happened in.
 */
export function DuoRounds({ id, matches, a, b, facts, initial }: Props) {
  const t = useT();
  const [pick, setPick] = useState(initial);
  const recent = matches.filter((m) => m.halves);
  const older = matches.filter((m) => !m.halves);
  const against = recent.some((m) => m.opponents);
  // Among opponents the round's colour says who won it, so lime means nothing there.
  const noWon = recent.every((m) => m.opponents) && "[&>li:first-child]:hidden";
  const infos = (["duel", "carry", "opened", "trade", "multi"] as const).filter((k) => facts.some((f) => f.key === k || (k === "opened" && f.key === "firstDeath")));

  return (
    <Panel
      id={id}
      title={t("raport.porownanie.sharedTitle")}
      summary={matches.length}
      actions={
        <div className="ml-auto flex min-w-0 items-center gap-3">
          <RoundLineLegend costly={false} className={cn("max-sm:hidden", noWon)} />
          {against && <span className="truncate text-xs text-[var(--text-secondary)] max-sm:hidden">{t("raport.porownanie.roundColor")}</span>}
          <InfoPopover label={t("raport.porownanie.infoLabel")}>
            <span className="grid gap-2">
              {infos.map((k) => (
                <span key={k}>{t(`raport.porownanie.factInfo.${k}`)}</span>
              ))}
              {older.length > 0 && <span>{t("raport.porownanie.recentOnly", { n: recent.length })}</span>}
            </span>
          </InfoPopover>
        </div>
      }
    >
      {facts.length > 0 && (
        <div
          role="group"
          aria-label={t("raport.porownanie.facts")}
          style={{ "--facts": facts.length } as React.CSSProperties}
          className="grid grid-cols-1 border-b border-[var(--border)] @[44rem]/studio:grid-cols-[repeat(var(--facts),minmax(0,1fr))] @[44rem]/studio:divide-x @[44rem]/studio:divide-[var(--border)]"
        >
          {facts.map((f) => (
            <FactButton key={f.key} fact={f} on={pick === f.key} onPick={() => setPick(pick === f.key ? null : f.key)} />
          ))}
        </div>
      )}
      <div className="flex items-center gap-3 border-b border-[var(--border)] px-3 py-2 text-xs text-[var(--text-secondary)] sm:hidden">
        <RoundLineLegend costly={false} className={cn(noWon)} />
        {against && <span className="truncate">{t("raport.porownanie.roundColor")}</span>}
      </div>
      {recent.map((m, i) => (
        <MatchRounds key={m.id} match={m} a={a} b={b} pick={pick} startOpen={i < OPEN_MATCHES} />
      ))}
      {older.length > 0 && (
        <details className="group">
          <summary className={cn("flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:px-5 [&::-webkit-details-marker]:hidden", FOCUS)}>
            {t("raport.porownanie.older")} <span className="font-mono text-[13px]">{older.length}</span>
            <ChevronDown className="ml-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          {older.map((m) => (
            <Link
              key={m.id}
              href={`/report/${m.id}?player=${a.steamId}`}
              prefetch={false}
              className={cn("flex min-h-14 items-center gap-3 border-t border-[var(--divider)] px-3 hover:bg-[var(--surface-2)] sm:px-5", FOCUS)}
            >
              <MatchName match={m} />
              <Ratings match={m} />
            </Link>
          ))}
        </details>
      )}
    </Panel>
  );
}

/** "9 : 2" as a tug of war; pressed, its rounds are marked below. */
function FactButton({ fact: f, on, onPick }: { fact: DuoFact; on: boolean; onPick: () => void }) {
  const t = useT();
  const number = (side: Side) => (
    <span className={cn("font-mono text-xl font-semibold leading-none tabular-nums @[44rem]/studio:text-2xl", side === "b" && "text-right")} style={{ color: colorOf(side) }}>
      {f[side]}
    </span>
  );
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      className={cn(
        "grid min-h-12 min-w-0 grid-cols-[34px_minmax(0,1fr)_34px] items-center gap-x-2 gap-y-1.5 px-3 py-1.5 transition-colors max-[43.99rem]:border-t max-[43.99rem]:border-[var(--divider)] max-[43.99rem]:first:border-t-0 @[44rem]/studio:grid-cols-[1fr_1fr] @[44rem]/studio:px-4 @[44rem]/studio:py-3 @[44rem]/studio:first:pl-5 @[44rem]/studio:last:pr-5",
        on ? "bg-[var(--surface-3)] shadow-[inset_0_-2px_0_var(--accent)]" : "hover:bg-[var(--surface-2)]",
        FOCUS
      )}
    >
      <span className={cn("col-start-2 row-start-1 truncate text-center text-[13px] @[44rem]/studio:col-span-2 @[44rem]/studio:col-start-1 @[44rem]/studio:text-left", on ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
        {t(`raport.porownanie.fact.${f.key}`)}
      </span>
      <span className="col-start-1 row-span-2 row-start-1 text-left @[44rem]/studio:row-span-1 @[44rem]/studio:row-start-2">{number("a")}</span>
      <span className="col-start-3 row-span-2 row-start-1 text-right @[44rem]/studio:col-start-2 @[44rem]/studio:row-span-1 @[44rem]/studio:row-start-2">{number("b")}</span>
      <span aria-hidden className="col-start-2 row-start-2 flex h-1.5 gap-0.5 @[44rem]/studio:col-span-2 @[44rem]/studio:col-start-1 @[44rem]/studio:row-start-3">
        {(["a", "b"] as const).map((side) => f[side] > 0 && <i key={side} className="h-full rounded-full" style={{ flexGrow: f[side], background: colorOf(side) }} />)}
      </span>
    </button>
  );
}

function MatchName({ match: m }: { match: DuoMatch }) {
  const t = useT();
  return (
    <>
      <MapThumb map={m.map} size="sm" className="max-sm:hidden" />
      <span className="min-w-0 text-left">
        <span className="block truncate font-display text-base font-semibold leading-5 text-[var(--text-primary)]">
          {m.mapName}{" "}
          <span className="font-mono">
            {m.score.own}:{m.score.opp}
          </span>
        </span>
        <span className="block truncate text-xs leading-4 text-[var(--text-tertiary)]">
          {m.date}, {t(m.opponents ? "raport.porownanie.opponents" : "raport.porownanie.teammates")}
        </span>
      </span>
    </>
  );
}

function Ratings({ match: m }: { match: DuoMatch }) {
  const t = useT();
  return (
    <span className="ml-auto flex shrink-0 items-baseline gap-2 whitespace-nowrap max-sm:flex-col-reverse max-sm:items-end max-sm:gap-0">
      <span className="text-xs text-[var(--text-tertiary)]">{t("raport.porownanie.rating")}</span>
      <span className="font-mono text-[15px] font-semibold tabular-nums">
        <span style={{ color: colorOf("a") }}>{m.rating.a}</span>
        <span className="text-[var(--text-tertiary)]"> : </span>
        <span style={{ color: colorOf("b") }}>{m.rating.b}</span>
      </span>
    </span>
  );
}

function MatchRounds({ match: m, a, b, pick, startOpen }: { match: DuoMatch; a: DuoPerson; b: DuoPerson; pick: DuoFactKey | null; startOpen: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(startOpen);
  const [pointed, setPointed] = useState<DuoRound | null>(null);

  const did = (line: DuoLine) =>
    [
      line.kills > 0 && `${line.kills} ${t(`raport.gora.line.kills.${pluralForm(locale, line.kills)}`)}`,
      line.died && t("raport.gora.death"),
      pick && line.facts[pick] !== undefined && t(`raport.porownanie.did.${pick}`),
    ]
      .filter(Boolean)
      .join(", ") || "–";

  const hrefOf = (r: DuoRound) => {
    const by = pick ? (["a", "b"] as const).find((side) => r[side].facts[pick] !== undefined) : undefined;
    return replayHref({
      matchId: m.id,
      round: r.nr,
      tick: (pick && by && r[by].facts[pick]) ?? undefined,
      player: by === "b" ? b.steamId : a.steamId,
    });
  };

  return (
    <section aria-label={`${m.mapName} ${m.score.own}:${m.score.opp}`} className="border-b border-[var(--border)] last:border-b-0">
      <div className="flex min-w-0 items-center gap-3 pr-3 sm:pr-5">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className={cn("flex min-h-[52px] min-w-0 shrink items-center gap-3 pl-3 sm:pl-5", FOCUS)}
        >
          <MatchName match={m} />
          <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform", open && "rotate-180")} />
        </button>
        <p aria-hidden className="flex min-w-0 flex-1 items-center justify-center gap-3 text-[13px] text-[var(--text-secondary)] max-lg:hidden">
          {pointed && (
            <>
              <b className="font-mono text-sm text-[var(--text-primary)]">R{pointed.nr}</b>
              {([[a, pointed.a, "a"], [b, pointed.b, "b"]] as const).map(([who, line, side]) => (
                <span key={side} className="min-w-0 truncate">
                  <b className="font-semibold" style={{ color: colorOf(side) }}>{who.name}</b> {did(line)}
                </span>
              ))}
            </>
          )}
        </p>
        <Ratings match={m} />
        <Link
          href={`/report/${m.id}?player=${a.steamId}`}
          prefetch={false}
          aria-label={`${t("raport.porownanie.openReport")}: ${m.mapName}`}
          className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-hover)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-3)] pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center", FOCUS)}
        >
          <FileText className="h-3.5 w-3.5" aria-hidden />
          <span className="max-sm:sr-only">{t("raport.porownanie.openReport")}</span>
        </Link>
      </div>
      {open && (
        <div className="flex px-2 pb-3 sm:px-5">
          <div aria-hidden className={cn("hidden w-[88px] shrink-0 flex-col justify-center gap-[26px] pr-3 pt-5 text-[13px] font-semibold @[60rem]/studio:flex", m.opponents && "pt-0")}>
            <span className="flex h-[52px] items-center"><span className="truncate" style={{ color: colorOf("a") }}>{a.name}</span></span>
            <span className="flex h-[52px] items-center"><span className="truncate" style={{ color: colorOf("b") }}>{b.name}</span></span>
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap gap-y-4 @[44rem]/studio:flex-nowrap @[44rem]/studio:gap-x-3" onPointerLeave={() => setPointed(null)}>
            {m.halves!.map((half) => (
              <div
                key={half.key}
                style={{ "--n": half.rounds.length } as React.CSSProperties}
                className="w-[calc(var(--n)/12*100%)] min-w-0 @[44rem]/studio:w-auto @[44rem]/studio:min-w-[46px] @[44rem]/studio:[flex:var(--n)]"
              >
                <HalfScore side={half.side} won={half.won} lost={half.lost} />
                <div className="flex">
                  {half.rounds.map((r) => (
                    <Link
                      key={r.nr}
                      href={hrefOf(r)}
                      prefetch={false}
                      aria-label={`${t("raport.porownanie.roundLabel", { n: r.nr })}. ${a.name}: ${did(r.a)}. ${b.name}: ${did(r.b)}. ${t("raport.gora.replay")}`}
                      onPointerEnter={(e) => e.pointerType === "mouse" && setPointed(r)}
                      onFocus={() => setPointed(r)}
                      onBlur={() => setPointed(null)}
                      className="group/rd min-w-0 flex-1 px-[1.5px] focus-visible:outline-none"
                    >
                      <Lane line={r.a} side="a" pick={pick} />
                      <span
                        className={cn(
                          "grid h-[26px] w-full place-items-center font-mono text-xs font-semibold tabular-nums transition-shadow duration-150 @[60rem]/studio:text-[13px]",
                          "rounded group-hover/rd:shadow-[0_0_0_2px_var(--text-secondary)] group-focus-visible/rd:shadow-[0_0_0_2px_var(--accent)]",
                          m.opponents
                            ? "text-[var(--on-accent)]"
                            : r.won
                              ? "bg-[var(--accent-2)] text-[var(--on-accent)]"
                              : "bg-[var(--surface-3)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)]"
                        )}
                        style={m.opponents ? { background: colorOf(r.won ? "a" : "b") } : undefined}
                      >
                        {r.nr}
                      </span>
                      <Lane line={r.b} side="b" pick={pick} />
                    </Link>
                  ))}
                </div>
                {m.opponents && <HalfScore side={half.side === "CT" ? "T" : "CT"} won={half.lost} lost={half.won} below />}
              </div>
            ))}
          </div>
        </div>
      )}
      {open && m.opponents && <Duels match={m} a={a} b={b} />}
    </section>
  );
}

/** Side and score of a half over the first player's lane; opponents also have their own under the second one. */
function HalfScore({ side, won, lost, below = false }: { side: DuoHalf["side"]; won: number; lost: number; below?: boolean }) {
  const color = side === "CT" ? "var(--ct-blue)" : "var(--t-gold)";
  return (
    <p
      className={cn("mx-[1.5px] flex h-[18px] gap-1.5 whitespace-nowrap font-mono text-xs font-semibold leading-none tabular-nums", below ? "items-end border-t-2" : "items-start border-b-2")}
      style={{ borderColor: color }}
    >
      <span style={{ color }}>{side}</span>
      <span className="text-[var(--text-secondary)]">
        {won}:{lost}
      </span>
    </p>
  );
}

/** One player's round: kills next to the round number, the death at the far edge. */
function Lane({ line, side, pick }: { line: DuoLine; side: Side; pick: DuoFactKey | null }) {
  const hit = pick != null && line.facts[pick] !== undefined;
  const up = side === "a";
  return (
    <span
      aria-hidden
      className={cn("flex w-full items-center transition-colors duration-150", up ? "flex-col rounded-t" : "flex-col-reverse rounded-b")}
      style={hit ? { background: `color-mix(in srgb, ${colorOf(side)} ${side === "a" ? 26 : 18}%, transparent)` } : undefined}
    >
      <span className="grid h-[18px] place-items-center">
        {line.died && (
          <X className={cn("h-3 w-3", hit ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")} strokeWidth={3} />
        )}
      </span>
      <span className={cn("flex h-[26px] w-full items-center gap-[1.5px] @[44rem]/studio:h-[36px] @[44rem]/studio:gap-0.5", up ? "flex-col-reverse pb-[3px]" : "flex-col pt-[3px]")}>
        {Array.from({ length: Math.min(MAX_PIPS, line.kills) }, (_, i) => (
          <i key={i} className="h-[3px] w-2/3 shrink-0 rounded-[1px] @[44rem]/studio:h-[5px]" style={{ background: colorOf(side) }} />
        ))}
      </span>
    </span>
  );
}

/** Every kill of one on the other, each a way into the replay. */
function Duels({ match: m, a, b }: { match: DuoMatch; a: DuoPerson; b: DuoPerson }) {
  const t = useT();
  if (m.duels.length === 0) return <p className="border-t border-[var(--divider)] px-3 py-3 text-sm text-[var(--text-tertiary)] sm:px-5">{t("raport.porownanie.never")}</p>;
  return (
    <ol className="grid grid-cols-2 gap-x-4 border-t border-[var(--divider)] px-3 py-1.5 sm:gap-x-6 sm:px-5 @[60rem]/studio:grid-cols-3">
      {m.duels.map((d) => (
        <li key={d.tick} className="min-w-0">
          <Link
            href={replayHref({ matchId: m.id, round: d.round, tick: d.tick, player: a.steamId })}
            prefetch={false}
            className={cn("group/duel -mx-1.5 flex min-h-10 items-center gap-2 rounded-md sm:gap-2.5 px-1.5 text-[13px] hover:bg-[var(--surface-2)] pointer-coarse:min-h-11", FOCUS)}
          >
            <span className="flex h-7 w-[92px] shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent-muted)] px-1.5 sm:w-[108px] sm:px-2 font-mono text-xs text-[var(--text-secondary)] group-hover/duel:bg-[var(--accent)] group-hover/duel:text-[var(--on-accent)]">
              <Play className="h-3 w-3 shrink-0 fill-current text-[var(--accent)] group-hover/duel:text-[var(--on-accent)]" aria-hidden />
              <b className="font-semibold text-[var(--text-primary)] group-hover/duel:text-[var(--on-accent)]">R{d.round}</b>
              <span className="ml-auto">{d.clock}</span>
            </span>
            <b className="min-w-0 truncate font-semibold max-sm:sr-only" style={{ color: colorOf(d.winner) }}>{(d.winner === "a" ? a : b).name}</b>
            {/* On a phone the weapon carries the winner's colour, the name is read out. */}
            <span className="min-w-0 truncate font-medium text-[var(--w)] sm:shrink-0 sm:font-normal sm:text-[var(--text-secondary)]" style={{ "--w": colorOf(d.winner) } as React.CSSProperties}>
              {d.weapon}
            </span>
            {d.headshot && <span className="shrink-0 font-mono text-xs font-semibold text-[var(--text-secondary)]">{t("raport.porownanie.hs")}</span>}
          </Link>
        </li>
      ))}
    </ol>
  );
}
