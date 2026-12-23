"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ClipboardCheck, ChevronLeft, ChevronRight, ExternalLink, Map as MapIcon, Play } from "lucide-react";
import { resultColor, type MatchResult } from "@/components/match";
import { LazyFindingClip } from "@/components/replay/finding-clip-lazy";
import { InfoPopover, buttonVariants } from "@/components/ui";
import type { RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

/** Clips offered in one go, newest first. */
const LAST = 8;
/** Causes listed before "Rzadsze". */
const ROWS = 7;
const TICKS_PER_S = 64;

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
  rate: { label: string; pct: string; sample: string; pro: string } | null;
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

/** The player's causes match by match, and the chosen one on the map. */
export function CauseBoard(data: BoardData) {
  const t = useT();
  const [picked, setPicked] = useState(0);
  const [more, setMore] = useState(false);
  const cause = data.causes[picked];
  const shown = more ? data.causes : data.causes.slice(0, ROWS);
  const single = data.matches.length === 1;
  const anyStale = data.matches.some((m) => m.stale || m.costly == null);
  // One analysed match without a situation: the "0" in its head is the whole answer.
  const clean = single && !cause && data.matches[0].costly != null;

  return (
    <div className="@container/board">
      <div className={cn("grid gap-4 @4xl/board:gap-0", cause && "@4xl/board:grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)]")}>
        <section aria-label={t("raport.gracz.grid")} className="@container min-w-0">
          {single ? <SingleHead {...data} /> : <GridHead {...data} />}
          <div className={cn(cause && "mt-2")}>
            {shown.map((row, i) => (
              <CauseRow key={row.key} row={row} data={data} active={i === picked} onPick={() => setPicked(i)} />
            ))}
          </div>
          {!cause && !clean && (
            <p className="px-3 py-6 text-sm text-[var(--text-secondary)]">
              {t(data.matches.some((m) => m.costly != null) ? "raport.gracz.noSituations" : "raport.gracz.noAnalysis")}
            </p>
          )}
          <div className={cn("flex min-h-11 flex-wrap items-center justify-between gap-x-4 px-3 text-[13px] text-[var(--text-tertiary)]", clean && !anyStale && "hidden")}>
            {data.causes.length > ROWS && (
              <button
                type="button"
                aria-expanded={more}
                onClick={() => {
                  setMore((v) => !v);
                  if (picked >= ROWS) setPicked(0);
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_var(--accent-glow)]"
              >
                {t("raport.gracz.rarer")} <span className="font-mono">{data.causes.length - ROWS}</span>
                <ChevronDown className={cn("h-4 w-4 transition-transform", more && "rotate-180")} aria-hidden />
              </button>
            )}
            {single && <span>{t("raport.gracz.trendFrom")}</span>}
            {anyStale && (
              <span className="inline-flex items-center gap-1.5">
                <StaleDot /> {t("raport.gracz.stale")}
                <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.staleInfo")}</InfoPopover>
              </span>
            )}
          </div>
        </section>
        {cause && <CausePanel key={cause.key} data={data} row={cause} />}
      </div>
    </div>
  );
}

const StaleDot = () => <span aria-hidden className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--warning)]" />;

/** Label, one column per match (never wider than a cell needs), the sum. */
const COLS = "grid w-full items-center [--label:104px] [--sum:32px] @lg:[--label:140px] @lg:[--sum:44px]";
const cols = (n: number) => ({ gridTemplateColumns: `var(--label) repeat(${n}, minmax(0, 64px)) minmax(0, 1fr) var(--sum)` });

function GridHead({ steamId, matches, average, costlyTotal }: BoardData) {
  const t = useT();
  const n = matches.length;
  const ratings = matches.map((m) => m.rating);
  const lo = Math.min(1, ...ratings);
  const hi = Math.max(1, ...ratings);
  const y = (v: number) => 70 - ((v - lo) / Math.max(0.1, hi - lo)) * 38;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const best = ratings.indexOf(Math.max(...ratings));
  const worst = ratings.indexOf(Math.min(...ratings));
  return (
    <>
      <div className={cn(COLS, "h-16")} style={cols(n)}>
        <h2 className="pl-3 font-display text-[15px] font-semibold leading-tight @lg:text-base">{t("raport.gracz.grid")}</h2>
        {matches.map((m) => (
          <Link
            key={m.id}
            href={`/report/${m.id}?player=${steamId}`}
            title={`${m.name} · ${m.date} · ${m.score}`}
            aria-label={`${m.name}, ${m.date}, ${m.score}`}
            className="flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg py-1 text-center text-xs leading-[1.35] transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]"
          >
            <span className="font-medium text-[var(--text-primary)] @lg:hidden">{m.codeShort}</span>
            <span className="hidden font-medium text-[var(--text-primary)] @lg:block @2xl:hidden">{m.code}</span>
            <span className="hidden max-w-full truncate font-medium text-[var(--text-primary)] @2xl:block">{m.name}</span>
            <span className="font-mono tabular-nums text-[var(--text-tertiary)]">
              <span className="@lg:hidden">{m.date.split(".")[0]}</span>
              <span className="hidden @lg:inline">{m.date}</span>
            </span>
            <span className="flex items-center gap-1 font-mono font-semibold tabular-nums" style={{ color: resultColor(m.result) }}>
              <span className="@lg:hidden">{t(`raport.gracz.result${m.result}`)}</span>
              <span className="hidden @lg:inline">{m.score}</span>
            </span>
          </Link>
        ))}
        <span />
        <span className="text-center text-xs text-[var(--text-tertiary)]">{t("raport.gracz.sum")}</span>
      </div>

      <div className={cn(COLS, "h-[70px] border-t border-[var(--border)]")} style={cols(n)}>
        <span className="pl-3 text-[13px] text-[var(--text-secondary)]">{t("raport.gracz.rating")}</span>
        <div className="relative h-full" style={{ gridColumn: `2 / ${n + 2}` }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full">
            <line x1="0" x2="100" y1={y(1)} y2={y(1)} stroke="var(--border-hover)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            <polyline
              points={ratings.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
              fill="none"
              stroke="var(--text-tertiary)"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {matches.map((m, i) => (
            <span key={m.id} className="absolute" style={{ left: `${x(i)}%`, top: `${y(m.rating)}%` }}>
              <span className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--text-secondary)] shadow-[0_0_0_3px_var(--canvas)]" />
              <span
                className={cn(
                  "absolute -translate-x-1/2 font-mono text-xs font-semibold leading-none tabular-nums",
                  m.rating >= 1 ? "bottom-2" : "top-2",
                  i !== best && i !== worst && "hidden @lg:block"
                )}
              >
                {m.ratingText}
              </span>
            </span>
          ))}
        </div>
        <span />
        <span className="text-center font-mono text-sm font-semibold tabular-nums">{average}</span>
      </div>

      <div className={cn(COLS, "h-10 border-y border-[var(--border)]")} style={cols(n)}>
        <SituationsLabel />
        {matches.map((m) => (
          <span key={m.id} className="relative text-center font-mono text-[13px] font-medium tabular-nums">
            {m.costly ?? "–"}
            {(m.stale || m.costly == null) && (
              <span className="absolute -top-1.5 right-[12%] leading-none">
                <StaleDot />
              </span>
            )}
          </span>
        ))}
        <span />
        <span className="text-center font-mono text-[15px] font-semibold tabular-nums">{costlyTotal}</span>
      </div>
    </>
  );
}

/** `full` where nothing around says what is costly. */
function SituationsLabel({ full = false }: { full?: boolean }) {
  const t = useT();
  return (
    <span className="flex items-center gap-2 whitespace-nowrap pl-3 text-[13px] text-[var(--text-secondary)]">
      {t(full ? "raport.gracz.costlyFull" : "raport.gracz.costly")}
      <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.costlyInfo")}</InfoPopover>
    </span>
  );
}

function SingleHead({ steamId, matches }: BoardData) {
  const t = useT();
  const m = matches[0];
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
      <div className="flex min-w-0 flex-1 flex-col pb-2 @lg:flex-row @lg:items-center @lg:pb-0">
        <Link
          href={`/report/${m.id}?player=${steamId}`}
          title={t("raport.gracz.openReport")}
          className="flex h-11 min-w-0 @lg:h-14 items-center gap-3 rounded-lg px-3 hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]"
        >
          <ClipboardCheck className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden />
          <span className="font-display text-lg font-semibold">{m.name}</span>
          <span className="font-mono text-base font-semibold tabular-nums" style={{ color: resultColor(m.result) }}>
            {m.score}
          </span>
          <span className="hidden font-mono text-[13px] tabular-nums text-[var(--text-tertiary)] @lg:inline">{m.date}</span>
          <ChevronRight className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />
        </Link>
        <span className="flex items-center pr-3 @lg:ml-auto">
          <SituationsLabel full />
          <span className="ml-2 font-mono text-[15px] font-semibold tabular-nums">{m.costly ?? "–"}</span>
        </span>
      </div>
      <Link
        href={`/replay/${m.id}?player=${steamId}`}
        aria-label={t("raport.gracz.inReplay")}
        className={cn(buttonVariants({ variant: "primary" }), "mr-2 h-11 w-11 shrink-0 gap-2 p-0 @lg:h-9 @lg:w-auto @lg:px-3.5")}
      >
        <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
        <span className="hidden @lg:inline">{t("raport.gracz.inReplay")}</span>
      </Link>
    </div>
  );
}

function CauseRow({ row, data, active, onPick }: { row: BoardCause; data: BoardData; active: boolean; onPick: () => void }) {
  const { matches, situations } = data;
  const n = matches.length;
  const single = n === 1;
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={`${row.name}: ${row.total}`}
      onClick={onPick}
      className={cn(
        "relative h-11 rounded-[10px] border border-transparent text-left transition-colors focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]",
        single ? "grid w-full grid-cols-[132px_minmax(0,1fr)_44px] items-center" : COLS,
        active
          ? "z-10 border-[var(--border-active)] bg-[var(--surface-2)] @4xl/board:-mr-px @4xl/board:w-[calc(100%+1px)] @4xl/board:rounded-r-none @4xl/board:border-r-transparent"
          : "hover:bg-[var(--surface-1)]"
      )}
      style={single ? undefined : cols(n)}
    >
      <span className="pl-[11px] pr-1 text-[13px] font-semibold leading-tight @lg:text-sm">{row.name}</span>
      {single ? (
        <span className="flex h-7 flex-wrap gap-1.5 overflow-hidden">
          {row.situations.map((s) => (
            <span
              key={situations[s].key}
              className="shrink-0 rounded-md bg-[color-mix(in_srgb,var(--mistake)_42%,var(--surface-1))] px-2.5 font-mono text-xs font-semibold leading-7"
            >
              R{situations[s].round}
            </span>
          ))}
        </span>
      ) : (
        matches.map((m, i) => (
          <span
            key={m.id}
            className={cn(
              "mx-px grid h-7 place-items-center rounded-md font-mono text-xs font-semibold tabular-nums @lg:mx-0.5 @lg:text-[13px]",
              !row.counts[i] && "font-normal text-[var(--text-disabled)]"
            )}
            style={{
              background: `color-mix(in srgb, var(--mistake) ${row.counts[i] ? Math.min(68, 22 + row.counts[i] * 11) : 0}%, var(--surface-1))`,
            }}
          >
            {m.costly == null ? "–" : row.counts[i]}
          </span>
        ))
      )}
      {!single && <span />}
      <span className="text-center font-mono text-base font-bold tabular-nums text-[var(--mistake)]">{row.total}</span>
    </button>
  );
}

// ─── The chosen cause ────────────────────────────────────

function CausePanel({ data, row }: { data: BoardData; row: BoardCause }) {
  const t = useT();
  const { matches, situations } = data;
  const list = row.situations.map((i) => situations[i]);
  const last = list.slice(0, LAST);
  const [map, setMap] = useState(row.maps[0].map);
  const [clip, setClip] = useState<number | null>(null);
  const single = matches.length === 1;
  const current = clip == null ? null : last[clip];

  return (
    <section
      aria-label={row.name}
      className="@container flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--border-active)] bg-[var(--surface-2)] p-4"
    >
      <div>
        <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--accent-hover)]">
          {row.name}
          <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.ruleInfo")}</InfoPopover>
        </div>
        <h2 className="text-balance font-display text-xl font-semibold leading-tight">{row.advice}</h2>
      </div>

      {current ? (
        <ClipView data={data} situations={last} index={clip!} onIndex={setClip} cause={row.name} />
      ) : (
        <>
          <div className="grid gap-3 @sm:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
            <CauseMap
              name={matches.find((m) => m.map === map)!.name}
              perMatch={single ? null : row.maps.find((m) => m.map === map)!.perMatch}
              map={data.maps[map]}
              situations={list.filter((s) => matches[s.m].map === map)}
            />
            <Facts row={row} list={list} />
          </div>
          <button type="button" onClick={() => setClip(0)} className={cn(buttonVariants({ variant: "cta" }), "h-11 w-full")}>
            <Play className="h-4 w-4 fill-current" aria-hidden />
            {t(list.length > LAST ? "raport.gracz.watchLast" : "raport.gracz.watch")}
            <span className="font-mono">{last.length}</span>
          </button>
          {row.maps.length > 1 && (
            <div className="-mx-1 -my-1 flex flex-wrap gap-0.5">
              {row.maps.map((s) => (
                <button
                  key={s.map}
                  type="button"
                  aria-pressed={s.map === map}
                  onClick={() => setMap(s.map)}
                  className="inline-flex h-8 items-center gap-1 rounded-md px-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] aria-pressed:bg-[var(--surface-4)] aria-pressed:text-[var(--text-primary)] max-md:h-11"
                >
                  {matches.find((m) => m.map === s.map)!.name}
                  <span className="font-mono font-semibold tabular-nums">{s.perMatch}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      <ul className="mt-auto grid grid-cols-4 gap-1.5">
        {last.map((s, i) => (
          <li key={`${s.m}-${s.key}`}>
            <Link
              href={s.report}
              aria-current={clip === i || undefined}
              className="flex h-11 flex-col items-center justify-center rounded-lg border border-[var(--border-hover)] bg-[var(--surface-1)] font-mono text-[13px] font-semibold leading-tight tabular-nums transition-colors hover:border-[var(--border-active)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] aria-[current]:border-[var(--accent-2)]"
            >
              R{s.round}
              <span className="font-sans text-xs font-normal text-[var(--text-secondary)]">
                {single ? s.clock ?? "–" : `${matches[s.m].code} ${matches[s.m].date}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Facts({ row, list }: { row: BoardCause; list: BoardSituation[] }) {
  const t = useT();
  const count = (f: (s: BoardSituation) => boolean) => list.filter(f).length;
  return (
    <dl className="flex flex-col justify-between divide-y divide-[var(--border)] text-[13px] text-[var(--text-secondary)] [&>div]:flex [&>div]:min-h-9 [&>div]:items-center [&>div]:justify-between [&>div]:gap-2 [&_dd]:font-mono [&_dd]:text-[15px] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:text-[var(--text-primary)]">
      <div>
        <dt>{t("raport.gracz.side")}</dt>
        <dd className="flex gap-3">
          <span className="text-[var(--t-gold)]">T {count((s) => s.side === "T")}</span>
          <span className="text-[var(--ct-blue)]">CT {count((s) => s.side === "CT")}</span>
        </dd>
      </div>
      <div>
        <dt>{t("raport.gracz.deaths")}</dt>
        <dd>{count((s) => s.death)}/{list.length}</dd>
      </div>
      <div>
        <dt>{t("raport.gracz.lostRounds")}</dt>
        <dd>{count((s) => s.lost)}/{list.length}</dd>
      </div>
      {row.rate && (
        <div className="!flex-wrap content-center py-1.5">
          <dt>{row.rate.label}</dt>
          <dd className="ml-auto text-right">
            {row.rate.pct} <span className="text-xs font-normal text-[var(--text-tertiary)]">{row.rate.sample}</span>
            <span className="block text-xs font-normal text-[var(--text-tertiary)]">{row.rate.pro}</span>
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
const MAP_PX = 170;

/**
 * Where each label fits without covering a bubble, another label or the map's
 * edge. One that fits nowhere stays off; its bubble keeps the name as a tooltip.
 */
function labelSides(spots: Array<{ label: string | null; x: number; y: number; n: number }>): Array<LabelSide | null> {
  type Box = [left: number, top: number, right: number, bottom: number];
  const px = (v: number) => (v / 100) * MAP_PX;
  const taken: Box[] = [
    [0, 0, 110, 28],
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
  perMatch,
  map,
  situations,
}: {
  name: string;
  perMatch: string | null;
  map: RadarConfig | null | undefined;
  situations: BoardSituation[];
}) {
  const t = useT();
  const visible = situations.filter((s) => s.at);
  const groups = new Map<string, { label: string | null; x: number; y: number; n: number }>();
  for (const s of visible) {
    const { x, y } = s.at!;
    const key = s.place ?? `${Math.round(x / 8)}|${Math.round(y / 8)}`;
    const g = groups.get(key) ?? { label: s.place, x: 0, y: 0, n: 0 };
    groups.set(key, { ...g, x: g.x + x, y: g.y + y, n: g.n + 1 });
  }
  const spots = [...groups.values()].map((g) => ({ ...g, x: g.x / g.n, y: g.y / g.n })).sort((a, b) => b.n - a.n);
  const image = map?.radarImage;
  const sides = labelSides(spots);
  return (
    <div
      role="img"
      aria-label={`${name}: ${spots.map((s) => `${s.label ?? "?"} ${s.n}`).join(", ")}`}
      className="relative aspect-square overflow-hidden rounded-[10px] bg-[var(--canvas)]"
    >
      {image && <span className="absolute inset-0 bg-cover opacity-75" style={{ backgroundImage: `url(${image})` }} />}
      <span className="absolute left-2 top-2 z-10 rounded-md bg-[var(--overlay)] px-2 py-0.5 text-[13px] font-semibold">
        {name} <span className="font-mono text-[var(--mistake)]">{perMatch ?? situations.length}</span>
        {perMatch && <span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">{t("raport.gracz.perMatch")}</span>}
      </span>
      {situations.length > visible.length && (
        <span className="absolute bottom-2 left-2 z-10 rounded-md bg-[var(--overlay)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
          {t("raport.gracz.offMap")} <span className="font-mono">{situations.length - visible.length}</span>
        </span>
      )}
      {spots.map((s, i) => {
        const size = bubble(s.n);
        return (
          <span
            key={`${s.x}-${s.y}`}
            title={s.label ?? undefined}
            className="absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[color-mix(in_srgb,var(--mistake)_82%,transparent)] font-mono text-xs font-bold leading-none text-[var(--on-accent)] shadow-[0_0_0_3px_var(--mistake-muted)]"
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
          </span>
        );
      })}
    </div>
  );
}

/** The latest situations one after another as 2D clips, each a click from the report and the full replay. */
function ClipView({
  data,
  situations,
  index,
  onIndex,
  cause,
}: {
  data: BoardData;
  situations: BoardSituation[];
  index: number;
  onIndex: (i: number | null) => void;
  cause: string;
}) {
  const t = useT();
  const s = situations[index];
  const m = data.matches[s.m];
  const step = (by: number) => onIndex((index + by + situations.length) % situations.length);
  const nav = "flex h-11 flex-1 items-center justify-center rounded-lg border border-[var(--border-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]";
  const link = "inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] @sm:min-h-9";
  return (
    <div className="grid gap-3 @sm:grid-cols-[minmax(0,1fr)_124px]">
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
        label={cause}
      />
      <div className="flex flex-col gap-1.5">
        {situations.length > 1 && (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => step(-1)} aria-label={t("raport.gracz.prev")} className={nav}>
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
            <span className="font-mono text-[13px] tabular-nums">{index + 1}/{situations.length}</span>
            <button type="button" onClick={() => step(1)} aria-label={t("raport.gracz.next")} className={nav}>
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
        <p className="flex flex-wrap items-baseline gap-x-2 py-1 text-[13px] text-[var(--text-secondary)]">
          <span className="font-mono text-base font-semibold text-[var(--text-primary)]">R{s.round}</span>
          <span className={s.side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]"}>{s.side}</span>
          {s.clock && <span className="font-mono">{s.clock}</span>}
          <span>
            {m.name} <span className="font-mono tabular-nums">{m.date}</span>
          </span>
        </p>
        <div className="flex flex-wrap gap-x-5 @sm:flex-col">
          <Link href={s.report} className={link}>
            <ExternalLink className="h-4 w-4" aria-hidden /> {t("raport.gracz.inReport")}
          </Link>
          <Link href={s.replay} className={link}>
            <Play className="h-4 w-4" aria-hidden /> {t("raport.gracz.inReplay")}
          </Link>
          <button type="button" onClick={() => onIndex(null)} className={link}>
            <MapIcon className="h-4 w-4" aria-hidden /> {t("raport.gracz.backToMap")}
          </button>
        </div>
      </div>
    </div>
  );
}
