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
import { MarkButton, useMark, type Mark } from "./mark";

const FOCUS = "focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]";
/** Matches whose rounds are open from the start. */
const OPEN_MATCHES = 2;
const MAX_PIPS = 5;

const colorOf = (side: Side) => PLAYER_COLORS[side === "a" ? "p1" : "p2"];

const isMarked = (mark: Mark | null, line: DuoLine): mark is Mark => mark != null && line.facts[mark.key] !== undefined;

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
  /** Facts without the one in the header. */
  facts: DuoFact[];
  /** Every fact these rounds have, for the explanations. */
  explained: DuoFactKey[];
}

/**
 * The rounds both players played, one above the other on one axis: the first
 * player's kills rise from the round, the second one's hang under it. Pressing
 * a fact marks the rounds it happened in.
 */
export function DuoRounds({ id, matches, a, b, facts, explained }: Props) {
  const t = useT();
  const locale = useLocale();
  const { mark } = useMark();
  const recent = matches.filter((m) => m.halves);
  const older = matches.filter((m) => !m.halves);
  const against = recent.some((m) => m.opponents);
  // Among opponents the round's colour says who won it, so lime means nothing there.
  const noWon = recent.every((m) => m.opponents) && "[&>li:first-child]:hidden";
  const infos = (["duel", "carry", "opened", "trade", "multi"] as const).filter((k) => explained.includes(k) || (k === "opened" && explained.includes("firstDeath")));
  const scope = older.length > 0 && <span className="whitespace-nowrap text-xs text-[var(--text-tertiary)]">{t("raport.porownanie.recent", { n: recent.length })}</span>;

  // The coloured column, by the name of the fact it marks now.
  const marked = mark && (
    <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-[var(--text-secondary)]">
      <i aria-hidden className="h-3.5 w-2.5 rounded-sm" style={{ background: `color-mix(in srgb, ${colorOf("a")} 40%, transparent)` }} />
      {t(`raport.porownanie.did.${mark.key}`)}
    </span>
  );

  return (
    <Panel
      id={id}
      title={t("raport.porownanie.sharedTitle")}
      summary={matches.length}
      actions={
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {scope}
          <span className="ml-auto" />
          <RoundLineLegend costly={false} className={cn("max-sm:hidden", noWon)} />
          <span className="max-sm:hidden">{marked}</span>
          {against && <span className="truncate text-xs text-[var(--text-secondary)] max-sm:hidden">{t("raport.porownanie.roundColor")}</span>}
          <InfoPopover label={t("raport.porownanie.infoLabel")}>
            <span className="grid gap-2">
              {infos.map((k) => (
                <span key={k}>{t(`raport.porownanie.factInfo.${k}`)}</span>
              ))}
            </span>
          </InfoPopover>
        </div>
      }
    >
      {/* A phone shows the matches first: the marked rounds are the picture of its first screen. */}
      {facts.length > 0 && recent.length > 1 && (
        <p className="order-1 border-b border-[var(--border)] px-3 py-2 font-display text-sm font-semibold @[44rem]/studio:hidden">
          {t(`raport.porownanie.allShared.${pluralForm(locale, recent.length)}`, { n: recent.length })}
        </p>
      )}
      {facts.length > 0 && (
        <div
          role="group"
          aria-label={t("raport.porownanie.facts")}
          style={{ "--facts": facts.length } as React.CSSProperties}
          className="order-1 grid grid-cols-2 gap-px border-b border-[var(--border)] bg-[var(--border)] @[44rem]/studio:order-none @[44rem]/studio:grid-cols-[repeat(var(--facts),minmax(0,1fr))]"
        >
          {facts.map((f) => (
            <FactButton key={f.key} fact={f} panel={id} />
          ))}
        </div>
      )}
      {recent.map((m, i) => (
        <MatchRounds key={m.id} match={m} a={a} b={b} mark={mark} startOpen={i < OPEN_MATCHES} />
      ))}
      <div className="order-first flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-3 py-2.5 text-xs text-[var(--text-secondary)] sm:hidden">
        <RoundLineLegend costly={false} className={cn(noWon)} />
        {marked}
        {against && <span className="truncate">{t("raport.porownanie.roundColor")}</span>}
      </div>
      {older.length > 0 && (
        <details className="group order-1">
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

/** "9 : 2" as a tug of war and how those rounds ended; pressed, they are marked below. */
function FactButton({ fact: f, panel }: { fact: DuoFact; panel: string }) {
  const t = useT();
  const side = (s: Side) => (
    <span className={cn("grid shrink-0 gap-1 font-mono tabular-nums", s === "b" && "text-right")}>
      <b className={cn("text-xl font-semibold leading-none @[44rem]/studio:text-2xl @[44rem]/studio:leading-none", !f.lead && "opacity-75")} style={{ color: colorOf(s) }}>{f[s]}</b>
      <span className="text-xs leading-none text-[var(--text-secondary)]">{f[s] > 0 ? `${f.won[s]}/${f[s]}` : "–"}</span>
    </span>
  );
  return (
    <MarkButton
      mark={{ key: f.key }}
      panel={panel}
      className="min-w-0 bg-[var(--surface-1)] px-3 py-2 text-left last:odd:col-span-2 @[44rem]/studio:px-4 @[44rem]/studio:py-3 @[44rem]/studio:first:pl-5 @[44rem]/studio:last:pr-5 @[44rem]/studio:last:odd:col-span-1"
      onClassName="[&>:first-child]:font-semibold [&>:first-child]:text-[var(--text-primary)] bg-[var(--surface-3)]"
    >
      <span className="flex items-center gap-2 text-[13px] leading-4 text-[var(--text-secondary)]">
        {/* The colour its rounds get above; hollow until it is pressed. */}
        <i aria-hidden className="h-3 w-2 shrink-0 rounded-sm border border-[var(--text-tertiary)] in-aria-pressed:border-transparent in-aria-pressed:bg-[var(--mark)]" style={{ "--mark": `color-mix(in srgb, ${colorOf("a")} 60%, transparent)` } as React.CSSProperties} />
        <span className="truncate">{t(`raport.porownanie.fact.${f.key}`)}</span>
      </span>
      <span className="mt-2 flex gap-2.5">
        {side("a")}
        <span className="grid min-w-0 flex-1 content-between">
          <span aria-hidden className="mt-[7px] flex h-1.5 gap-0.5 @[44rem]/studio:mt-[9px]">
            {(["a", "b"] as const).map((s) => f[s] > 0 && <i key={s} className="h-full rounded-full" style={{ flexGrow: f[s], background: colorOf(s) }} />)}
          </span>
          <span className="truncate text-center text-xs leading-none text-[var(--text-tertiary)]">{t("raport.porownanie.wonShort")}</span>
        </span>
        {side("b")}
      </span>
    </MarkButton>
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

function MatchRounds({ match: m, a, b, mark, startOpen, className }: { match: DuoMatch; a: DuoPerson; b: DuoPerson; mark: Mark | null; startOpen: boolean; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(startOpen);
  const [pointed, setPointed] = useState<DuoRound | null>(null);

  const did = (line: DuoLine) => {
    const fact = isMarked(mark, line) ? mark.key : null;
    return [
      line.kills > 0 && `${line.kills} ${t(`raport.gora.line.kills.${pluralForm(locale, line.kills)}`)}`,
      line.died && t("raport.gora.death"),
      fact && t(`raport.porownanie.did.${fact}`),
    ]
      .filter(Boolean)
      .join(", ") || "–";
  };

  const hrefOf = (r: DuoRound) => {
    const by = (["a", "b"] as const).find((side) => isMarked(mark, r[side]));
    return replayHref({
      matchId: m.id,
      round: r.nr,
      tick: (mark && by && r[by].facts[mark.key]) ?? undefined,
      player: by === "b" ? b.steamId : a.steamId,
    });
  };

  return (
    <section aria-label={`${m.mapName} ${m.score.own}:${m.score.opp}`} className={cn("border-b border-[var(--border)] last:border-b-0", className)}>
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
                      data-marked={isMarked(mark, r.a) || isMarked(mark, r.b) || undefined}
                      className="group/rd min-w-0 flex-1 scroll-mt-32 scroll-mb-8 px-[1.5px] focus-visible:outline-none"
                    >
                      <Lane line={r.a} other={r.b} side="a" mark={mark} />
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
                      <Lane line={r.b} other={r.a} side="b" mark={mark} />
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
function Lane({ line, other, side, mark }: { line: DuoLine; other: DuoLine; side: Side; mark: Mark | null }) {
  const hit = isMarked(mark, line);
  // The death the mark is about: his own first one, or the one the other player dealt him.
  const fell = mark?.key === "firstDeath" ? hit : mark?.key === "duel" && isMarked(mark, other);
  const up = side === "a";
  return (
    <span
      aria-hidden
      className={cn("flex w-full items-center transition-colors duration-150", up ? "flex-col rounded-t" : "flex-col-reverse rounded-b")}
      style={hit ? { background: `color-mix(in srgb, ${colorOf(side)} ${side === "a" ? 26 : 18}%, transparent)` } : undefined}
    >
      <span className="grid h-[18px] place-items-center">
        {line.died && (
          <X className={cn("h-3 w-3", fell ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")} strokeWidth={3} />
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

/** Every kill of one on the other, under the name of who got it; each is a way into the replay. */
function Duels({ match: m, a, b }: { match: DuoMatch; a: DuoPerson; b: DuoPerson }) {
  const t = useT();
  if (m.duels.length === 0) return <p className="border-t border-[var(--divider)] px-3 py-3 text-sm text-[var(--text-tertiary)] sm:px-5">{t("raport.porownanie.never")}</p>;
  return (
    <div className="grid grid-cols-2 divide-x divide-[var(--divider)] border-t border-[var(--divider)]">
      {([[a, "a"], [b, "b"]] as const).map(([who, side]) => {
        const duels = m.duels.filter((d) => d.winner === side);
        return (
          <section key={side} className="min-w-0 px-3 pb-2 pt-2.5 sm:px-5">
            <h3 className="flex items-baseline gap-2 text-[13px] font-semibold" style={{ color: colorOf(side) }}>
              <span className="truncate">{who.name}</span>
              <span className="font-mono tabular-nums">{duels.length}</span>
            </h3>
            <ol className="grid grid-cols-1 gap-x-4 pt-1 @[60rem]/studio:grid-cols-2">
              {duels.map((d) => (
                <li key={d.tick} className="min-w-0">
                  <Link
                    href={replayHref({ matchId: m.id, round: d.round, tick: d.tick, player: who.steamId })}
                    prefetch={false}
                    className={cn("group/duel -mx-1.5 flex min-h-9 items-center gap-2 rounded-md px-1.5 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] pointer-coarse:min-h-11 sm:gap-2.5", FOCUS)}
                  >
                    <span className="flex h-7 w-[84px] shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent-muted)] px-1.5 font-mono text-xs text-[var(--text-secondary)] group-hover/duel:bg-[var(--accent)] group-hover/duel:text-[var(--on-accent)] sm:w-[108px] sm:px-2">
                      <Play className="h-3 w-3 shrink-0 fill-current text-[var(--accent)] group-hover/duel:text-[var(--on-accent)]" aria-hidden />
                      <b className="font-semibold text-[var(--text-primary)] group-hover/duel:text-[var(--on-accent)]">R{d.round}</b>
                      <span className="ml-auto">{d.clock}</span>
                    </span>
                    <span className="min-w-0 truncate">{d.weapon}</span>
                    {d.headshot && <span className="shrink-0 font-mono text-xs font-semibold">{t("raport.porownanie.hs")}</span>}
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
