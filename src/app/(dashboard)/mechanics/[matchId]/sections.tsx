import Link from "next/link";
import { Play, Skull } from "lucide-react";
import { Panel } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import { PEEK_TYPES, type PeekTally, type PeekType } from "@/lib/analysis/aim";
import type { WeaponMechanics } from "@/lib/analysis/movement";
import { causeName } from "@/lib/findings/causes";
import { SMALL_SAMPLE, type MechanicsMoment } from "@/lib/findings/mechanics-view";
import type { AimSummary } from "@/lib/findings/report";
import { situationHref } from "@/lib/findings/situations";
import { fmtRoundTime } from "@/lib/findings/view";
import type { TFunction } from "@/lib/i18n/translate";
import { weaponLabel } from "@/lib/utils/weapons";
import { cn } from "@/lib/utils/cn";
import { Fold } from "./fold";

/** The one name too long for its column, as players say it. */
const nameOf = (weapon: string) => (weapon === "deagle" ? "Deagle" : weaponLabel(weapon));

const TOP_WEAPONS = 4;
const TOP_MOMENTS = 4;

const HEAD = "py-2 text-right text-xs font-medium text-[var(--text-tertiary)] first:pl-4 first:text-left last:pr-4 md:first:pl-5 md:last:pr-5";
const CELL = "h-10 whitespace-nowrap text-right font-mono text-sm tabular-nums text-[var(--text-primary)] first:pl-4 first:text-left first:font-sans first:font-medium last:pr-4 md:first:pl-5 md:last:pr-5";
const QUIET = "text-[var(--text-tertiary)]";

/** "26%", or "2/5" in grey when a percentage would say too much. */
function Rate({ part, of }: { part: number; of: number }) {
  if (of === 0) return <td className={cn(CELL, QUIET)}>–</td>;
  return of < SMALL_SAMPLE ? (
    <td className={cn(CELL, QUIET)}>{`${part}/${of}`}</td>
  ) : (
    <td className={CELL} title={`${part}/${of}`}>{`${Math.round((part / of) * 100)}%`}</td>
  );
}

export function WeaponsPanel({ weapons, t }: { weapons: WeaponMechanics[]; t: TFunction }) {
  if (weapons.length === 0) return null;
  const sorted = [...weapons].sort((a, b) => b.shots - a.shots);
  // One weapon left over is a row, not something to unfold.
  const top = sorted.length === TOP_WEAPONS + 1 ? sorted.length : TOP_WEAPONS;
  const table = (rows: WeaponMechanics[], head: boolean) => (
    <table className="w-full table-fixed">
      <colgroup>
        {["w-[27%]", "w-[15%]", "w-[17%]", "w-[12%]", "w-[13%]", "w-[16%]"].map((w, i) => (
          <col key={i} className={w} />
        ))}
      </colgroup>
      <thead className={head ? undefined : "sr-only"}>
        <tr>
          <th scope="col" className={HEAD}>{t("raport.mechanika.weapon")}</th>
          <th scope="col" className={HEAD}>{t("raport.mechanika.shots")}</th>
          <th scope="col" className={HEAD}>{t("raport.mechanika.accuracy")}</th>
          <th scope="col" className={HEAD}>{t("raport.mechanika.hs")}</th>
          <th scope="col" className={HEAD}>{t("raport.mechanika.firstBullet")}</th>
          <th scope="col" className={HEAD}>{t("raport.mechanika.moving")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((w) => (
          <tr key={w.weapon} className="border-t border-[var(--border)]">
            <th scope="row" className={cn(CELL, "truncate")}>{nameOf(w.weapon)}</th>
            <td className={CELL}>{w.shots}</td>
            <Rate part={w.hits} of={w.shots} />
            <Rate part={w.headHits} of={w.hits} />
            <Rate part={w.firstShotHits} of={w.firstShots} />
            <Rate part={w.firstShotsMoving} of={w.firstShots} />
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <Panel
      id="mechanika.bronie"
      title={t("raport.mechanika.weapons")}
      summary={`${nameOf(sorted[0].weapon)} ${sorted[0].hits}/${sorted[0].shots}`}
      actions={<InfoPopover label={t("raport.mechanika.weapons")}>{t("raport.mechanika.weaponsInfo", { n: SMALL_SAMPLE })}</InfoPopover>}
    >
      {table(sorted.slice(0, top), true)}
      {sorted.length > top && (
        <Fold label={t("raport.mechanika.rest")} count={sorted.length - top} className="border-t border-[var(--border)]">
          {table(sorted.slice(top), false)}
        </Fold>
      )}
    </Panel>
  );
}

/** Situations with a mechanical mistake; each opens its clip in the report. */
export function MomentsPanel({
  moments,
  allCostly,
  matchId,
  steamId,
  t,
}: {
  moments: MechanicsMoment[];
  /** Costly situations of any kind, so the count here agrees with the report's. */
  allCostly: number;
  matchId: string;
  steamId: string;
  t: TFunction;
}) {
  const costly = moments.filter((m) => m.situation.costly);
  const other = moments.filter((m) => !m.situation.costly);
  const top = costly.length === TOP_MOMENTS + 1 ? costly.length : TOP_MOMENTS;
  const list = (items: MechanicsMoment[]) => (
    <ul>
      {items.map(({ situation: s, causes }) => {
        const names = causes.map((c) => t(causeName(c)));
        return (
          <li key={s.key} className="border-t border-[var(--border)] first:border-t-0">
            <Link
              href={situationHref(matchId, steamId, s.key)}
              title={names.join(", ")}
              className="group flex min-h-11 items-center gap-3 px-4 py-1.5 text-sm leading-snug hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] md:min-h-10 md:px-5"
            >
              <span className="flex w-[88px] shrink-0 gap-2 font-mono tabular-nums">
                <span className="text-[var(--text-primary)]">R{s.round}</span>
                <span className="text-[var(--text-tertiary)]">{fmtRoundTime(s.roundTime, s.plantTime)}</span>
              </span>
              <span className="min-w-0 text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
                {names.slice(0, 2).join(", ")}
                {names.length > 2 && <span className="font-mono text-[var(--text-tertiary)]"> +{names.length - 2}</span>}
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-3">
                {s.death && <Skull className="h-3.5 w-3.5 text-[var(--mistake)]" role="img" aria-label={t("raport.mechanika.death")} />}
                <Play className="h-3 w-3 fill-current text-[var(--accent-hover)]" aria-hidden />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <Panel
      id="mechanika.momenty"
      title={t("raport.mechanika.moments")}
      summary={costly.length}
      actions={
        <>
          <InfoPopover label={t("raport.mechanika.moments")}>{t("raport.mechanika.momentsInfo")}</InfoPopover>
          {costly.length > 0 && (
            <span className="ml-auto font-mono text-[13px] text-[var(--text-tertiary)]">{t("raport.mechanika.momentsOf", { n: costly.length, all: allCostly })}</span>
          )}
        </>
      }
    >
      {costly.length === 0 && <p className="px-4 py-3 text-sm text-[var(--text-tertiary)] md:px-5">{t("raport.mechanika.noMoments")}</p>}
      {list(costly.slice(0, top))}
      {costly.length > top && (
        <Fold label={t("raport.mechanika.rest")} count={costly.length - top} className="border-t border-[var(--border)]">
          {list(costly.slice(top))}
        </Fold>
      )}
      {other.length > 0 && (
        <Fold label={t("raport.mechanika.uncostly")} count={other.length} className="border-t border-[var(--border)]">
          {list(other)}
        </Fold>
      )}
    </Panel>
  );
}

export interface PeekData extends AimSummary {
  peekTypes: Record<PeekType, PeekTally>;
  visibility: string;
}

/** Shooting totals that have no pro norm. */
export interface ShotTotals {
  shots: number;
  movingShots: number;
  sprayShots: number;
  sprayShotsMoving: number;
  shotBeforeStop: number;
  counterStrafeMedianMs: number | null;
}

/** Peek kinds and the raw counts behind the metrics. */
export function PeeksDetails({ aim, mech, t }: { aim: PeekData | null; mech: ShotTotals; t: TFunction }) {
  const facts: Array<[string, string | number]> = [
    ...(aim
      ? ([
          [t("raport.mechanika.fact.duels"), aim.duels],
          [t("raport.mechanika.fact.unseen"), aim.duelsUnseen],
          [t("raport.mechanika.fact.firstHits"), `${aim.preaims} / ${aim.flicks} / ${aim.trackings}`],
        ] as Array<[string, string | number]>)
      : []),
    [t("raport.mechanika.fact.allMoving"), `${mech.movingShots}/${mech.shots}`],
    [t("raport.mechanika.fact.sprayMoving"), `${mech.sprayShotsMoving}/${mech.sprayShots}`],
    [t("raport.mechanika.fact.beforeStop"), mech.shotBeforeStop],
    [t("raport.mechanika.fact.strafeMedian"), mech.counterStrafeMedianMs == null ? "–" : `${Math.round(mech.counterStrafeMedianMs)} ms`],
    ...(aim
      ? ([
          [t("raport.mechanika.fact.airShots"), aim.airShots],
          [t("raport.mechanika.fact.jumps"), aim.jumps],
        ] as Array<[string, string | number]>)
      : []),
  ];
  const visibility = aim && (["spotted", "mixed", "fov"] as const).find((v) => v === aim.visibility);
  return (
    <div className="grid border-t border-[var(--border)] lg:grid-cols-2">
      {aim && (
        <div className="lg:border-r lg:border-[var(--border)]">
          <table className="w-full table-fixed">
            <thead>
              <tr>
                <th scope="col" className={cn(HEAD, "w-[40%]")}>{t("raport.mechanika.peek")}</th>
                <th scope="col" className={HEAD}>{t("raport.mechanika.count")}</th>
                <th scope="col" className={HEAD}>{t("raport.mechanika.won")}</th>
                <th scope="col" className={HEAD}>{t("raport.mechanika.lost")}</th>
              </tr>
            </thead>
            <tbody>
              {PEEK_TYPES.map((type) => {
                const row = aim.peekTypes[type] ?? { count: 0, won: 0, lost: 0 };
                return (
                  <tr key={type} className="border-t border-[var(--border)]">
                    <th scope="row" className={CELL}>
                      <span className="flex items-center gap-2">
                        {t(`raport.mechanika.peekType.${type}.name`)}
                        <InfoPopover label={t("raport.wspolne.info")}>{t(`raport.mechanika.peekType.${type}.info`)}</InfoPopover>
                      </span>
                    </th>
                    {[row.count, row.won, row.lost].map((n, i) => (
                      <td key={i} className={cn(CELL, n === 0 && QUIET)}>{n}</td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visibility && (
            <p className="border-t border-[var(--border)] px-4 py-3 text-[13px] text-[var(--text-tertiary)] md:px-5">
              {t(`raport.mechanika.visibility.${visibility}`)}
            </p>
          )}
        </div>
      )}
      <dl className="max-lg:border-t max-lg:border-[var(--border)]">
        {facts.map(([label, value], i) => (
          <div key={label} className={cn("flex min-h-9 items-center justify-between gap-4 px-4 text-sm md:px-5", i > 0 && "border-t border-[var(--border)]")}>
            <dt className="text-[var(--text-secondary)]">{label}</dt>
            <dd className="whitespace-nowrap font-mono tabular-nums text-[var(--text-primary)]">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
