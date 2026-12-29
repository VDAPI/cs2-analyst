import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { InfoPopover } from "@/components/ui";
import { causeOf } from "@/lib/findings/causes";
import type { PlayerDeath } from "@/lib/findings/deaths";
import { MIN_NUMBER_SAMPLES } from "@/lib/findings/numbers";
import type { ReportMetric } from "@/lib/findings/report";
import type { LineHalf } from "@/lib/findings/round-line";
import { sideOut, SIDES, type SideLane, type MetricBySide as Row } from "@/lib/findings/side-numbers";
import { situationHref } from "@/lib/findings/situations";
import type { getT } from "@/lib/i18n/server";
import { METRIC_GROUPS } from "@/lib/norms/view";
import { cn } from "@/lib/utils/cn";
import type { Side } from "@/lib/utils/sideSplit";
import { metricText, momentsText, nameOfMetric, normText, samplesText } from "./match-numbers";
import { StandingTag } from "./number-axis";
import { MomentsLink } from "./situation-watch";

type I18n = Pick<Awaited<ReturnType<typeof getT>>, "t" | "locale">;

const GROUPS = [
  { key: "aim", categories: ["shooting", "aim", "duels"] },
  { key: "team", categories: ["utility", "teamplay"] },
] as const;
const metricsOf = (categories: readonly string[]) => METRIC_GROUPS.filter((g) => categories.includes(g.category)).flatMap((g) => g.metrics);

const SIDE_DOT: Record<Side, string> = { CT: "bg-[var(--ct-blue)]", T: "bg-[var(--t-gold)]" };
const SIDE_RING: Record<Side, string> = { CT: "border-[var(--ct-blue)]", T: "border-[var(--t-gold)]" };
const rowId = (metric: ReportMetric) => `liczba-${metric.key}`;
const PEER = "h-2 w-2 rounded-full bg-[var(--text-secondary)] opacity-40";

/**
 * One player on CT and on T. On top each side in one line: rounds, K/D and
 * the numbers that clearly stand out there. Below every number with two short
 * axes on one scale, so the gap between the two dots is the difference; one
 * axis for the whole match where a side alone has too few tries.
 */
export function SideNumbers({
  rows,
  name,
  halves,
  deaths,
  source,
  noteOf,
  moreHref,
  i18n,
}: {
  rows: Row[];
  name: string;
  halves: LineHalf[];
  deaths: Pick<PlayerDeath, "side">[];
  /** Null where the situations can't be opened. */
  source: { matchId: string; steamId: string } | null;
  /** A short extra line under a name: the median of the player's rank. */
  noteOf: (metric: ReportMetric) => string | null;
  moreHref: string | null;
  i18n: I18n;
}) {
  const { t } = i18n;
  // A match given up before half-time has one side only.
  const played = SIDES.filter((side) => halves.some((h) => h.side === side));
  const groups = GROUPS.map((g) => ({ key: g.key, rows: metricsOf(g.categories).flatMap((key) => rows.find((r) => r.metric.key === key) ?? []) })).filter((g) => g.rows.length > 0);
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
      <div className={cn("grid grid-cols-1 divide-y divide-[var(--border)] border-b border-[var(--border)] sm:divide-x sm:divide-y-0", played.length > 1 && "sm:grid-cols-2")}>
        {played.map((side) => (
          <SideSummary key={side} side={side} rows={rows} halves={halves} deaths={deaths} i18n={i18n} />
        ))}
      </div>
      <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--border)] px-3 py-1.5 text-[13px] text-[var(--text-secondary)] sm:px-5">
        <span className="flex min-w-0 items-center gap-1.5">
          {played.map((side) => (
            <span key={side} aria-hidden className={cn("h-3 w-3 shrink-0 rounded-full", SIDE_DOT[side])} />
          ))}
          <span className="truncate">{name}</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className={PEER} />
          {t("raport.gora.pro.others")}
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-3.5 w-0.5 bg-[var(--text-tertiary)]" />
          {t("raport.gora.pro.middle")}
        </span>
        <span>→ {t("raport.mechanika.numbers.direction")}</span>
        <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gora.pro.info", { n: MIN_NUMBER_SAMPLES })}</InfoPopover>
        {moreHref && (
          <Link
            href={moreHref}
            className="ml-auto flex items-center gap-1 rounded text-[var(--accent-hover)] underline-offset-4 hover:underline focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11"
          >
            {t("raport.gora.pro.all")}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )}
      </div>
      <div className="divide-y divide-[var(--border)]">
        {groups.map((g) => (
          <section key={g.key} aria-label={t(`raport.gora.pro.group.${g.key}`)} className="px-3 pb-2 pt-4 sm:px-5">
            <h3 className="font-display text-base font-semibold">{t(`raport.gora.pro.group.${g.key}`)}</h3>
            <ul className="divide-y divide-[var(--border)]">
              {g.rows.map((r) => (
                <MetricRow key={r.metric.key} row={r} source={source} note={noteOf(r.metric)} i18n={i18n} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function SideSummary({ side, rows, halves, deaths, i18n }: { side: Side; rows: Row[]; halves: LineHalf[]; deaths: Pick<PlayerDeath, "side">[]; i18n: I18n }) {
  const { t } = i18n;
  const mine = halves.filter((h) => h.side === side);
  const sum = (of: (h: LineHalf) => number) => mine.reduce((n, h) => n + of(h), 0);
  const kills = sum((h) => h.rounds.reduce((n, r) => n + r.kills, 0));
  const out = sideOut(rows, side);
  const judged = rows.some((r) => r.lanes.some((l) => l.side === side && l.row));
  const fact = (label: string, value: string) => (
    <div className="flex items-baseline gap-2">
      <dt className="text-[13px] text-[var(--text-secondary)]">{label}</dt>
      <dd className="font-mono text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
  return (
    <section aria-label={t("raport.gora.pro.side", { side })} className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h3 className="flex items-center gap-2 font-display text-lg font-semibold">
          <span aria-hidden className={cn("h-3 w-3 rounded-full", SIDE_DOT[side])} />
          {side}
        </h3>
        <dl className="flex flex-wrap items-baseline gap-x-6">
          {fact(t("raport.gora.pro.rounds"), `${sum((h) => h.won)}:${sum((h) => h.lost)}`)}
          {fact(t("raport.gora.pro.kd"), `${kills}/${deaths.filter((d) => d.side === side).length}`)}
        </dl>
      </div>
      {out.length === 0 ? (
        <p className="mt-1 text-sm leading-7 text-[var(--text-secondary)]">{t(judged ? "raport.gora.pro.level" : "raport.gora.pro.few")}</p>
      ) : (
        <ul className="mt-1">
          {out.map(({ metric, lane }) => (
            <li key={metric.key} className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm leading-7">
              <a href={`#${rowId(metric)}`} className="rounded font-medium underline-offset-4 hover:underline focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none">
                {nameOfMetric(metric, i18n)}
              </a>
              <span className="font-mono font-semibold tabular-nums">{metricText({ value: lane.value, unit: metric.unit }, i18n)}</span>
              {lane.row && <StandingTag standing={lane.row.standing} out={lane.row.out} t={t} className="leading-5" />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MetricRow({ row, source, note, i18n }: { row: Row; source: { matchId: string; steamId: string } | null; note: string | null; i18n: I18n }) {
  const { t } = i18n;
  const { metric: m, whole, lanes } = row;
  return (
    <li id={rowId(m)} className="grid min-w-0 scroll-mt-4 grid-cols-1 items-center gap-x-6 gap-y-1 py-2.5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <div className="min-w-0">
        <p className="text-[15px] font-semibold leading-snug">{nameOfMetric(m, i18n)}</p>
        <div className="flex flex-wrap items-center gap-x-3 text-[13px] text-[var(--text-secondary)]">
          {lanes.length > 1 && (
            <span>
              {t("raport.gora.pro.match")} <span className="font-mono tabular-nums text-[var(--text-primary)]">{metricText(m, i18n)}</span>
            </span>
          )}
          {note && <span className="text-[var(--text-tertiary)]">{note}</span>}
          {source && whole && whole.situations.length > 0 && (
            <MomentsLink
              keys={whole.situations}
              cause={causeOf(m.type)}
              href={situationHref(source.matchId, source.steamId, whole.situations[0])}
              label={momentsText(whole.situations.length, whole.costly, i18n)}
              className="-my-0.5 pointer-coarse:-my-3"
            />
          )}
        </div>
      </div>
      <div className="min-w-0">
        {lanes.map((lane) => (
          <Lane key={lane.side ?? "all"} lane={lane} metric={m} i18n={i18n} />
        ))}
      </div>
    </li>
  );
}

function Lane({ lane, metric, i18n }: { lane: SideLane; metric: ReportMetric; i18n: I18n }) {
  const { t } = i18n;
  const { side, me, others, median, row } = lane;
  const format = (v: number) => normText(v, metric.unit, i18n);
  const own = { value: lane.value, unit: metric.unit };
  return (
    <div className="grid h-7 grid-cols-[2rem_3.75rem_minmax(0,1fr)_6rem] items-center gap-x-2 sm:grid-cols-[2rem_4rem_4.75rem_minmax(0,1fr)_4.5rem_6.25rem]">
      <span className={cn("text-xs font-semibold", side === "CT" ? "text-[var(--ct-blue)]" : side === "T" ? "text-[var(--t-gold)]" : "font-medium text-[var(--text-secondary)]")}>
        {side ?? t("raport.gora.pro.match")}
      </span>
      <span className={cn("whitespace-nowrap font-mono text-[15px] tabular-nums", row ? "font-semibold" : "text-[var(--text-tertiary)]")}>{metricText(own, i18n)}</span>
      <span className="hidden truncate font-mono text-xs tabular-nums text-[var(--text-tertiary)] sm:block">
        {metric.unit !== "" && lane.samples > 0 && samplesText({ key: metric.key, samples: lane.samples, ...own }, t)}
      </span>
      <span aria-hidden className="relative h-full min-w-0 max-sm:mr-1.5">
        {(row || others.length > 0) && <span className="absolute inset-x-0 top-1/2 h-px bg-[var(--border-hover)]" />}
        {median && <span className="absolute inset-y-1.5 w-0.5 -translate-x-1/2 bg-[var(--text-tertiary)]" style={{ left: `${median.pos}%` }} />}
        {others.map((d) => (
          <span key={d.steamId} title={`${d.name} ${format(d.value)}`} className={cn("absolute top-1/2 -translate-x-1/2 -translate-y-1/2", PEER)} style={{ left: `${d.pos}%` }} />
        ))}
        {me != null && (row || others.length > 0) && (
          <span
            className={cn(
              "absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-[0_0_0_2px_var(--surface-1)]",
              // Nobody to compare with on this side: a ring, there only for the gap to the other side.
              row ? cn("border-[var(--text-primary)]", side ? SIDE_DOT[side] : "bg-[var(--accent)]") : cn("bg-[var(--surface-1)]", side && SIDE_RING[side])
            )}
            style={{ left: `${me}%` }}
          />
        )}
      </span>
      <span className="hidden items-center gap-1.5 whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-tertiary)] sm:flex">
        {median && (
          <>
            <span aria-hidden className="h-3 w-0.5 bg-[var(--text-tertiary)]" />
            {format(median.value)}
          </>
        )}
      </span>
      {row ? (
        <StandingTag standing={row.standing} out={row.out} t={t} className={cn("justify-self-end", row.out && "-mr-1.5")} />
      ) : (
        <span className="justify-self-end whitespace-nowrap text-[13px] text-[var(--text-tertiary)]">{t(me != null ? "raport.mechanika.fewPeers" : "raport.gora.pro.few")}</span>
      )}
    </div>
  );
}
