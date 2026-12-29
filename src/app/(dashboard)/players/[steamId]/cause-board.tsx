"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Play } from "lucide-react";
import { MapThumb, resultColor, type MatchResult } from "@/components/match";
import { SituationPreview } from "@/components/match/situation-preview";
import { LazyFindingClip } from "@/components/replay/finding-clip-lazy";
import { InfoPopover, buttonVariants } from "@/components/ui";
import type { RadarConfig } from "@/lib/canvas/radar";
import { loopAround } from "@/lib/clips/clip";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { useMatchFocus } from "./match-focus";

/** Causes listed before "Rzadsze". */
const ROWS = 5;
/** Matches from which a line says something about form. */
const TREND_FROM = 3;
const TICKS_PER_S = 64;
const FOCUS = "focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]";

export interface BoardMatch {
  id: string;
  /** Null while the match has no findings yet. */
  costly: number | null;
  map: string;
  name: string;
  /** Three letters for a narrow column, two for a phone. */
  code: string;
  codeShort: string;
  /** "21.12" */
  date: string;
  score: string;
  /** "21/12" */
  kd: string;
  result: MatchResult;
  rating: number;
  ratingText: string;
  stale: boolean;
}

export interface BoardSituation {
  m: number;
  key: string;
  round: number;
  side: "CT" | "T";
  lost: boolean;
  death: boolean;
  /** Game clock; null for an outdated analysis, whose clock was wrong. */
  clock: string | null;
  /** Percent of the radar image; null when no kill tells the place. */
  at: { x: number; y: number } | null;
  place: string | null;
  from: number;
  tick: number;
  to: number;
  target: string | null;
  /** The clip window in the match report, and the moment in the full replay. */
  report: string;
  replay: string;
}

/** Texts come ready from the server, so the finding catalog stays out of the browser. */
export interface BoardCause {
  key: string;
  name: string;
  advice: string;
  counts: number[];
  total: number;
  situations: number[];
  /** The map to look at first is in front. */
  maps: Array<{ map: string; perMatch: string }>;
  /** `pro` only once it is measured. */
  rate: { label: string; pct: string; sample: string; pro: string | null } | null;
}

interface BoardData {
  steamId: string;
  matches: BoardMatch[];
  situations: BoardSituation[];
  causes: BoardCause[];
  maps: Record<string, RadarConfig | null>;
  average: string;
  costlyTotal: number;
}

/** The latest matches side by side and, under them, what cost the player in each; the open cause shows its moments in place. */
export function CauseBoard(data: BoardData) {
  const t = useT();
  const { matches, causes } = data;
  const [open, setOpen] = useState<string | null>(causes[0]?.key ?? null);
  const [index, setIndex] = useState(0);
  const [more, setMore] = useState(false);
  const shown = more ? causes : causes.slice(0, ROWS);
  const pick = (key: string | null, at = 0) => {
    setOpen(key);
    setIndex(at);
  };
  const waiting = matches.every((m) => m.costly == null);
  const anyStale = matches.some((m) => m.stale || m.costly == null);

  return (
    <div className="@container/board min-w-0">
      {matches.length > 1 && <BoardHead {...data} />}
      {shown.map((row) => (
        <CauseRow key={row.key} row={row} data={data} open={open === row.key} index={index} onPick={pick} />
      ))}
      {causes.length === 0 && (
        <p className="border-t border-[var(--border)] px-3 py-5 text-sm text-[var(--text-secondary)] sm:px-5">
          {t(waiting ? "raport.gracz.noAnalysis" : "raport.gracz.noSituations")}
        </p>
      )}
      {(causes.length > ROWS || anyStale) && (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 border-t border-[var(--border)] px-3 text-[13px] text-[var(--text-secondary)] sm:px-5">
          {causes.length > ROWS && (
            <button
              type="button"
              aria-expanded={more}
              onClick={() => {
                setMore((v) => !v);
                if (causes.findIndex((c) => c.key === open) >= ROWS) pick(causes[0].key);
              }}
              className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-lg hover:text-[var(--text-primary)]", FOCUS)}
            >
              {t("raport.gracz.rarer")} <span className="font-mono">{causes.length - ROWS}</span>
              <ChevronDown className={cn("h-4 w-4 transition-transform", more && "rotate-180")} aria-hidden />
            </button>
          )}
          {anyStale && (
            <span className="inline-flex items-center gap-1.5">
              <StaleDot /> {t("raport.gracz.stale")}
              <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.staleInfo")}</InfoPopover>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

const StaleDot = () => <span aria-hidden className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warning)]" />;

/** Label, one equal column per match, the sum (pointless for one match). */
const COLS = "grid w-full items-stretch px-1 [--label:94px] [--sum:36px] sm:px-3 @lg/board:[--label:136px] @lg/board:[--sum:52px] @4xl/board:[--label:168px]";
/** Few columns leave room for the longest cause in one line. */
const wide = (n: number) => n <= 4 && "@4xl/board:[--label:208px]";
const cols = (n: number) => ({ gridTemplateColumns: `var(--label) repeat(${n}, minmax(0, 1fr))${n > 1 ? " var(--sum)" : ""}` });
/** Two matches read from the left: the score, the count and the rounds start on one line. More of them are centred. */
const START = "@2xl/board:justify-start @2xl/board:pl-3";
const LABEL = "flex min-w-0 items-center gap-1 pl-2 text-[13px] @lg/board:gap-2 text-[var(--text-secondary)]";

function BoardHead({ steamId, matches, average, costlyTotal }: BoardData) {
  const t = useT();
  const { match, setMatch } = useMatchFocus();
  const n = matches.length;
  const ratings = matches.map((m) => m.rating);
  const [lo, hi] = [Math.min(1, ...ratings), Math.max(1, ...ratings)];
  const y = (v: number) => 68 - ((v - lo) / Math.max(0.1, hi - lo)) * 30;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const ends = [ratings.indexOf(Math.max(...ratings)), ratings.indexOf(Math.min(...ratings))];
  const trend = n >= TREND_FROM;
  return (
    <>
      <div className={cn(COLS, wide(n), "py-1.5")} style={cols(n)}>
        <span />
        {matches.map((m, i) => (
          <Link
            key={m.id}
            href={`/report/${m.id}?player=${steamId}`}
            title={`${t("raport.gracz.openReport")} · ${m.name} ${m.date} ${m.score}`}
            aria-label={`${m.name}, ${m.date}, ${m.score}`}
            onPointerEnter={() => setMatch(i)}
            onPointerLeave={() => setMatch(null)}
            className={cn("@container/col mx-px min-w-0 rounded-lg transition-colors duration-150", match === i && "bg-[var(--surface-3)]", FOCUS)}
          >
            <span className={cn("flex min-h-14 flex-col items-center justify-center text-xs leading-[1.4]", !trend && "@2xl/board:hidden")}>
              <span className="max-w-full font-semibold @[70px]/col:truncate @[210px]/col:font-display @[210px]/col:text-[15px]">
                <span className="@[34px]/col:hidden">{m.codeShort}</span>
                <span className="hidden @[34px]/col:inline @[70px]/col:hidden">{m.code}</span>
                <span className="hidden @[70px]/col:inline">{m.name}</span>
              </span>
              <span className="font-mono tabular-nums text-[var(--text-tertiary)]">
                <span className="@[42px]/col:hidden">{m.date.split(".")[0]}</span>
                <span className="hidden @[42px]/col:inline">{m.date}</span>
              </span>
              <span className="font-mono font-semibold tabular-nums @[210px]/col:text-base" style={{ color: resultColor(m.result) }}>
                <span className="@[42px]/col:hidden">{t(`raport.gracz.result${m.result}`)}</span>
                <span className="hidden @[42px]/col:inline">{m.score}</span>
              </span>
            </span>
            {!trend && (
              <span className="hidden min-h-14 items-center gap-3 pl-3 @2xl/board:flex">
                <span className="w-[4.5rem] font-mono text-2xl font-bold tabular-nums" style={{ color: resultColor(m.result) }}>{m.score}</span>
                <MapThumb map={m.map} size="md" className="hidden @[300px]/col:block" />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate font-display text-base font-semibold">{m.name}</span>
                  <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{m.date}</span>
                </span>
                <HeadFact label={t("raport.gracz.rating")} value={m.ratingText} className="ml-3" />
                <HeadFact label="K/D" value={m.kd} className="hidden @[400px]/col:block" />
              </span>
            )}
          </Link>
        ))}
        <span className="self-center text-center text-xs text-[var(--text-tertiary)]">{t("raport.gracz.sum")}</span>
      </div>

      {trend && (
        <div className={cn(COLS, wide(n), "h-[76px] border-t border-[var(--border)]")} style={cols(n)}>
          <span className={LABEL}>{t("raport.gracz.rating")}</span>
          <div className="relative h-full" style={{ gridColumn: `2 / ${n + 2}` }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full">
              <line x1="0" x2="100" y1={y(1)} y2={y(1)} stroke="var(--border-hover)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
              <polyline points={ratings.map((v, i) => `${x(i)},${y(v)}`).join(" ")} fill="none" stroke="var(--text-secondary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            {matches.map((m, i) => (
              <span key={m.id} className="absolute" style={{ left: `${x(i)}%`, top: `${y(m.rating)}%` }}>
                <span
                  className={cn(
                    "absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_0_3px_var(--surface-1)]",
                    match === i ? "bg-[var(--accent)]" : "bg-[var(--text-primary)]"
                  )}
                />
                <span className={cn("absolute -translate-x-1/2 font-mono text-xs font-semibold leading-none tabular-nums", m.rating >= 1 ? "bottom-2.5" : "top-2.5", !ends.includes(i) && "hidden @lg/board:block")}>
                  {m.ratingText}
                </span>
              </span>
            ))}
          </div>
          <span className="self-center text-center font-mono text-[13px] font-semibold tabular-nums @lg/board:text-[15px]">{average}</span>
        </div>
      )}

      <div className={cn(COLS, wide(n), "min-h-11 border-t border-[var(--border)]")} style={cols(n)}>
        <span className={LABEL}>
          <span className="@lg/board:hidden">{t("raport.gracz.costly")}</span>
          <span className="hidden @lg/board:inline">{t("raport.gracz.costlyFull")}</span>
          {/* No room next to ten narrow columns on a phone. */}
          <span className={cn(n > 5 && "hidden @lg/board:inline")}>
            <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.costlyInfo")}</InfoPopover>
          </span>
        </span>
        {matches.map((m) => (
          <span key={m.id} className={cn("flex min-w-0 items-center justify-center font-mono text-[15px] font-semibold tabular-nums", n < TREND_FROM && START)}>
            {m.costly ?? "–"}
            {(m.stale || m.costly == null) && (
              <span className="mb-3 ml-1 leading-none">
                <StaleDot />
              </span>
            )}
          </span>
        ))}
        <span className="self-center text-center font-mono text-[15px] font-semibold tabular-nums">{costlyTotal}</span>
      </div>
    </>
  );
}

/** One match has nothing to stand next to: its numbers in one line. */
/** One match needs no columns: its score and the count stand in the panel's header, right above the clip. */
export function SingleHead({ match: m, steamId }: { match: BoardMatch; steamId: string }) {
  const t = useT();
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2.5">
      <b title={t("raport.gracz.costlyFull")} className="font-mono text-base font-semibold tabular-nums">{m.costly ?? "–"}</b>
      {(m.stale || m.costly == null) && <StaleDot />}
      <Link href={`/report/${m.id}?player=${steamId}`} title={t("raport.gracz.openReport")} className={cn("ml-auto flex min-h-11 min-w-0 items-center gap-2 rounded-lg text-[13px] text-[var(--text-secondary)] hover:underline", FOCUS)}>
        <span className="truncate max-sm:hidden">{m.name} <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{m.date}</span></span>
        <span className="font-mono text-[15px] font-bold tabular-nums" style={{ color: resultColor(m.result) }}>{m.score}</span>
      </Link>
      <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.costlyInfo")}</InfoPopover>
    </span>
  );
}

const HeadFact = ({ label, value, className }: { label: string; value: string; className?: string }) => (
  <span className={cn("font-mono tabular-nums", className)}>
    <span className="block font-sans text-xs font-normal leading-tight text-[var(--text-tertiary)]">{label}</span>
    <span className="text-[15px] font-semibold leading-tight">{value}</span>
  </span>
);

/** One cause across the matches: its rounds where a column has room for them, their number where it doesn't. */
function CauseRow({ row, data, open, index, onPick }: { row: BoardCause; data: BoardData; open: boolean; index: number; onPick: (key: string | null, at?: number) => void }) {
  const { match, setMatch } = useMatchFocus();
  const { matches, situations } = data;
  const n = matches.length;
  const first = (m: number) => row.situations.findIndex((i) => situations[i].m === m);
  return (
    <div className={cn("border-t border-[var(--border)]", open && "bg-[var(--surface-2)]")}>
      <div className={cn(COLS, wide(n), "min-h-12")} style={cols(n)}>
        <button type="button" aria-expanded={open} aria-label={`${row.name}: ${row.total}`} onClick={() => onPick(open ? null : row.key)} className={cn("flex min-h-12 min-w-0 items-center gap-1.5 rounded-lg pl-2 pr-1 text-left text-[13px] font-semibold leading-tight @lg/board:text-sm", FOCUS)}>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-150 max-sm:hidden", !open && "-rotate-90")} aria-hidden />
          {row.name}
          {n === 1 && <span className="ml-auto pr-2 font-mono text-base font-bold tabular-nums text-[var(--mistake)]">{row.total}</span>}
        </button>
        {matches.map((m, i) => {
          const count = row.counts[i];
          const at = first(i);
          const own = row.situations.flatMap((s, k) => (situations[s].m === i ? [{ s: situations[s], k }] : []));
          return (
            <span key={m.id} onPointerEnter={() => setMatch(i)} onPointerLeave={() => setMatch(null)} className={cn("@container/cell flex min-w-0 items-center justify-center", n < TREND_FROM && START, n === 1 && "justify-start", match === i && n > 1 && "bg-[color-mix(in_srgb,var(--surface-3)_60%,transparent)]")}>
              {count > 0 ? (
                <>
                  <button
                    type="button"
                    aria-label={`${row.name}, ${m.name} ${m.date}: ${count}`}
                    onClick={() => onPick(row.key, at)}
                    className={cn("mx-px grid h-9 w-full place-items-center rounded-md font-mono text-[13px] font-semibold tabular-nums @[110px]/cell:hidden", FOCUS)}
                    style={{ background: `color-mix(in srgb, var(--mistake) ${Math.min(68, 22 + count * 11)}%, var(--surface-1))` }}
                  >
                    {count}
                  </button>
                  <span className={cn("hidden max-h-[84px] flex-wrap items-center gap-1 overflow-hidden py-1.5 @[110px]/cell:flex", n > 1 && "justify-center")}>
                    {own.map(({ s, k }) => (
                      <button
                        key={s.key}
                        type="button"
                        aria-pressed={open && index === k}
                        onClick={() => onPick(row.key, k)}
                        className={cn(
                          "h-8 rounded-md bg-[color-mix(in_srgb,var(--mistake)_34%,var(--surface-1))] px-2.5 font-mono text-[13px] font-semibold tabular-nums hover:bg-[color-mix(in_srgb,var(--mistake)_52%,var(--surface-1))] aria-pressed:shadow-[inset_0_0_0_2px_var(--text-primary)] max-md:h-9",
                          FOCUS
                        )}
                      >
                        R{s.round}
                        {s.clock && <span className="ml-1.5 hidden font-normal text-[var(--text-secondary)] @[230px]/cell:inline">{s.clock}</span>}
                      </button>
                    ))}
                  </span>
                </>
              ) : (
                <span className="font-mono text-[13px] text-[var(--text-disabled)]">{m.costly == null ? "–" : "0"}</span>
              )}
            </span>
          );
        })}
        {n > 1 && <span className="self-center text-center font-mono text-base font-bold tabular-nums text-[var(--mistake)]">{row.total}</span>}
      </div>
      {open && <CauseDetail data={data} row={row} index={index} onIndex={(k) => onPick(row.key, k)} />}
    </div>
  );
}

// ─── The open cause ──────────────────────────────────────

/** The chosen moment, where the cause repeats, and what to do about it. */
function CauseDetail({ data, row, index, onIndex }: { data: BoardData; row: BoardCause; index: number; onIndex: (k: number) => void }) {
  const t = useT();
  const { matches, situations } = data;
  const list = row.situations.map((i) => situations[i]);
  const s = list[index];
  const m = matches[s.m];
  const [playing, setPlaying] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const watch = () => {
    setPlaying((v) => !v);
    // On a phone the button is below the clip it starts.
    if (!playing) stage.current?.scrollIntoView({ block: "nearest" });
  };
  const [alive, setAlive] = useState(false);
  const single = matches.length === 1;
  const placed = list.filter((o) => o.at && matches[o.m].map === m.map).length;
  const step = (by: number) => onIndex((index + by + list.length) % list.length);
  const nav = cn("grid h-11 w-11 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] md:h-9 md:w-9", FOCUS);
  const link = cn("inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] md:min-h-9", FOCUS);

  return (
    <div className={cn("grid gap-4 px-3 pb-4 pt-1 sm:px-5 @3xl/board:gap-5", placed > 1 ? "@3xl/board:grid-cols-[minmax(0,1.1fr)_minmax(0,0.72fr)_minmax(0,1fr)]" : "@3xl/board:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]")}>
      <div ref={stage} className="min-w-0 scroll-mt-16">
        {playing ? (
          <LazyFindingClip
            key={`${m.id}-${s.key}`}
            matchId={m.id}
            mapName={m.name}
            mapConfig={data.maps[m.map] ?? null}
            roundNumber={s.round}
            tick={s.tick}
            steamId={data.steamId}
            targetSteamId={s.target}
            severity="high"
            clip={{ before: 4, after: 1.5 }}
            range={{ from: Math.max(s.from - 2 * TICKS_PER_S, s.tick - 14 * TICKS_PER_S), to: s.tick + 1.5 * TICKS_PER_S }}
            autoLoad
            label={row.name}
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            onPointerEnter={() => setAlive(true)}
            onPointerLeave={() => setAlive(false)}
            aria-label={`${row.name}, ${m.name}, R${s.round}`}
            className="group/shot relative block h-60 w-full overflow-hidden rounded-lg border border-[var(--border-hover)] hover:border-[var(--border-active)] focus-visible:shadow-[0_0_0_2px_var(--accent-glow)] focus-visible:outline-none @3xl/board:h-[272px]"
          >
            <SituationPreview
              matchId={m.id}
              mapName={m.name}
              mapConfig={data.maps[m.map] ?? null}
              round={s.round}
              tick={s.tick}
              {...loopAround(s.tick)}
              mistake
              steamId={data.steamId}
              target={s.target}
              severity="high"
              playing={alive}
              className="absolute inset-0 h-full w-full"
            />
            <span aria-hidden className="absolute bottom-2 right-2 grid h-10 w-10 place-items-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] group-hover/shot:bg-[var(--accent-hover)]">
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            </span>
          </button>
        )}
        <div className="flex min-h-11 items-center gap-2 pt-1 text-sm text-[var(--text-secondary)]">
          <span className="font-mono text-base font-semibold text-[var(--text-primary)]">R{s.round}</span>
          <span className={cn("font-mono font-semibold", s.side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]")}>{s.side}</span>
          {s.clock && <span className="font-mono tabular-nums">{s.clock}</span>}
          <span className="min-w-0 flex-1 truncate">
            {s.place ?? m.name}
            {!single && <span className="ml-2 font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{m.code} <span className="max-sm:hidden">{m.date}</span></span>}
          </span>
          {list.length > 1 && (
            <span className="flex items-center">
              <button type="button" onClick={() => step(-1)} aria-label={t("raport.gracz.prev")} className={nav}>
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </button>
              <span className="font-mono text-[13px] tabular-nums">{index + 1}/{list.length}</span>
              <button type="button" onClick={() => step(1)} aria-label={t("raport.gracz.next")} className={nav}>
                <ChevronRight className="h-4 w-4" aria-hidden />
              </button>
            </span>
          )}
        </div>
      </div>

      {placed > 1 && (
        <div className={cn("min-w-0 @max-3xl/board:order-last @max-3xl/board:max-w-[340px]", single && "@max-3xl/board:hidden")}>
          <CauseMap
            name={m.name}
            map={data.maps[m.map]}
            situations={list.filter((o) => matches[o.m].map === m.map)}
            current={s}
            onPick={(o) => onIndex(list.indexOf(o))}
          />
          {!single && (
            <div className="flex min-h-11 flex-wrap items-center gap-0.5 pt-1 text-sm">
              <span className="mr-1 text-xs text-[var(--text-tertiary)]">{t("raport.gracz.perMatch")}</span>
              {row.maps.map((o) => (
                <button
                  key={o.map}
                  type="button"
                  disabled={row.maps.length === 1}
                  aria-pressed={o.map === m.map}
                  onClick={() => onIndex(list.findIndex((q) => matches[q.m].map === o.map))}
                  className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] text-[var(--text-secondary)] enabled:hover:text-[var(--text-primary)] enabled:aria-pressed:bg-[var(--surface-4)] aria-pressed:text-[var(--text-primary)] disabled:px-0 max-md:h-11", FOCUS)}
                >
                  {matches.find((q) => q.map === o.map)!.name}
                  <span className="font-mono font-semibold tabular-nums">{o.perMatch}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="flex items-start gap-2">
          <span className="text-balance font-display text-xl font-semibold leading-tight sm:text-2xl">{row.advice}</span>
          <InfoPopover label={t("raport.wspolne.info")} className="mt-0.5">{t("raport.gracz.ruleInfo")}</InfoPopover>
        </h3>
        <Facts row={row} list={list} led={data.causes[0].key === row.key} />
        <div className="flex flex-wrap items-center gap-x-6">
          <button type="button" onClick={watch} className={cn(buttonVariants({ variant: playing ? "secondary" : "cta" }), "h-11 w-full gap-2")}>
            {!playing && <Play className="h-4 w-4 fill-current" aria-hidden />}
            {t(playing ? "raport.gracz.stop" : "raport.gracz.watch")}
            {!playing && list.length > 1 && <span className="font-mono">{list.length}</span>}
          </button>
          <Link href={s.report} className={link}>
            <ExternalLink className="h-4 w-4" aria-hidden /> {t("raport.gracz.inReport")}
          </Link>
          <Link href={s.replay} className={cn(link, "text-[var(--accent-hover)]")}>
            <Play className="h-4 w-4 fill-current" aria-hidden /> {t("raport.gracz.inReplay")}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** `led`: the headline tile already splits this cause by side. */
function Facts({ row, list, led }: { row: BoardCause; list: BoardSituation[]; led: boolean }) {
  const t = useT();
  const count = (f: (s: BoardSituation) => boolean) => list.filter(f).length;
  // One situation is described by its own row; the split starts with the second.
  const deaths = count((s) => s.death);
  if (list.length < 2 && !row.rate) return null;
  return (
    <dl className="divide-y divide-[var(--border)] border-y border-[var(--border)] text-sm text-[var(--text-secondary)] [&>div]:flex [&>div]:min-h-9 [&>div]:items-center [&>div]:justify-between [&>div]:gap-3 [&_dd]:shrink-0 [&_dd]:font-mono [&_dd]:text-[15px] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:text-[var(--text-primary)]">
      {list.length > 1 && (
        <>
          {!led && (
            <div>
              <dt>{t("raport.gracz.side")}</dt>
              <dd className="flex gap-4">
                <span className="text-[var(--ct-blue)]">CT {count((s) => s.side === "CT")}</span>
                <span className="text-[var(--t-gold)]">T {count((s) => s.side === "T")}</span>
              </dd>
            </div>
          )}
          {/* Every one a death is the usual case and says nothing. */}
          {deaths < list.length && (
            <div>
              <dt>{t("raport.gracz.deaths")}</dt>
              <dd>{deaths}/{list.length}</dd>
            </div>
          )}
          <div>
            <dt>{t("raport.gracz.lostRounds")}</dt>
            <dd>{count((s) => s.lost)}/{list.length}</dd>
          </div>
        </>
      )}
      {row.rate && (
        <div>
          <dt className="min-w-0">{row.rate.label}</dt>
          <dd>
            {row.rate.pct} <span className="text-xs font-normal text-[var(--text-tertiary)]">{row.rate.sample}</span>
            {row.rate.pro && <span className="ml-2 text-xs font-normal text-[var(--text-tertiary)]">{row.rate.pro}</span>}
          </dd>
        </div>
      )}
    </dl>
  );
}

const bubble = (n: number) => Math.min(32, 16 + n * 3);

const LABEL_SIDE = {
  below: "top-[calc(100%+3px)]",
  above: "bottom-[calc(100%+3px)]",
  right: "left-[calc(100%+3px)]",
  left: "right-[calc(100%+3px)]",
} as const;
type LabelSide = keyof typeof LABEL_SIDE;

/** Map width the labels are laid out for: about what the panel gives it at its narrowest. */
const MAP_PX = 215;

/**
 * Where each label fits without covering a bubble, another label or the map's
 * edge. One that fits nowhere stays off; its bubble keeps the name as a tooltip.
 */
function labelSides(spots: Array<{ label: string | null; x: number; y: number; n: number }>): Array<LabelSide | null> {
  type Box = [left: number, top: number, right: number, bottom: number];
  const px = (v: number) => (v / 100) * MAP_PX;
  const taken: Box[] = [
    ...spots.map((s): Box => {
      const r = bubble(s.n) / 2;
      return [px(s.x) - r, px(s.y) - r, px(s.x) + r, px(s.y) + r];
    }),
  ];
  return spots.map((s) => {
    if (!s.label) return null;
    const [w, h, r] = [s.label.length * 6 + 8, 15, bubble(s.n) / 2 + 3];
    const [x, y] = [px(s.x), px(s.y)];
    const boxes: Record<LabelSide, Box> = {
      below: [x - w / 2, y + r, x + w / 2, y + r + h],
      above: [x - w / 2, y - r - h, x + w / 2, y - r],
      right: [x + r, y - h / 2, x + r + w, y + h / 2],
      left: [x - r - w, y - h / 2, x - r, y + h / 2],
    };
    const fits = (b: Box) =>
      b[0] >= 0 && b[1] >= 0 && b[2] <= MAP_PX && b[3] <= MAP_PX && taken.every((o) => b[2] <= o[0] || b[0] >= o[2] || b[3] <= o[1] || b[1] >= o[3]);
    const side = (Object.keys(boxes) as LabelSide[]).find((k) => fits(boxes[k])) ?? null;
    if (side) taken.push(boxes[side]);
    return side;
  });
}

/** Situations of one map as bubbles, one per named place. */
function CauseMap({
  name,
  map,
  situations,
  current,
  onPick,
}: {
  name: string;
  map: RadarConfig | null | undefined;
  situations: BoardSituation[];
  current: BoardSituation;
  onPick: (s: BoardSituation) => void;
}) {
  const t = useT();
  const visible = situations.filter((s) => s.at);
  const groups = new Map<string, { label: string | null; x: number; y: number; n: number; list: BoardSituation[] }>();
  for (const s of visible) {
    const { x, y } = s.at!;
    const key = s.place ?? `${Math.round(x / 8)}|${Math.round(y / 8)}`;
    const g = groups.get(key) ?? { label: s.place, x: 0, y: 0, n: 0, list: [] };
    groups.set(key, { ...g, x: g.x + x, y: g.y + y, n: g.n + 1, list: [...g.list, s] });
  }
  const spots = [...groups.values()].map((g) => ({ ...g, x: g.x / g.n, y: g.y / g.n })).sort((a, b) => b.n - a.n);
  const image = map?.radarImage;
  const sides = labelSides(spots);
  return (
    <div
      role="group"
      aria-label={`${name}: ${spots.map((s) => `${s.label ?? "?"} ${s.n}`).join(", ")}`}
      className="relative aspect-square overflow-hidden rounded-[10px] bg-[var(--canvas)]"
    >
      {image && <span className="absolute inset-0 bg-cover" style={{ backgroundImage: `url(${image})` }} />}
      {situations.length > visible.length && (
        <span className="absolute bottom-2 left-2 z-10 rounded-md bg-[var(--overlay)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
          {t("raport.gracz.offMap")} <span className="font-mono">{situations.length - visible.length}</span>
        </span>
      )}
      {spots.map((s, i) => {
        const size = bubble(s.n);
        const on = s.list.includes(current);
        return (
          <button
            key={`${s.x}-${s.y}`}
            type="button"
            // Again the next one of the same place; the arrows go through all of them.
            onClick={() => onPick(s.list[(s.list.indexOf(current) + 1) % s.list.length])}
            aria-label={`${s.label ?? name} ${s.n}`}
            title={s.label ?? undefined}
            className={cn(
              "absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[color-mix(in_srgb,var(--mistake)_82%,transparent)] font-mono text-xs font-bold leading-none text-[var(--on-accent)] after:absolute after:-inset-1.5 focus-visible:outline-none",
              on ? "z-10 shadow-[0_0_0_2px_var(--canvas),0_0_0_4px_var(--text-primary)]" : "shadow-[0_0_0_3px_var(--mistake-muted)] focus-visible:shadow-[0_0_0_3px_var(--accent)]"
            )}
            style={{ left: `${s.x}%`, top: `${s.y}%`, width: size, height: size }}
          >
            {s.n}
            {sides[i] && (
              <span
                className={cn(
                  "absolute whitespace-nowrap rounded bg-[var(--overlay)] px-1 font-sans text-xs font-semibold leading-[1.35] text-[var(--text-primary)]",
                  LABEL_SIDE[sides[i]]
                )}
              >
                {s.label}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
