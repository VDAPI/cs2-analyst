import Link from "next/link";
import { momentsText } from "@/components/match/match-numbers";
import { MoreRows } from "@/components/match/more-rows";
import { NumberAxis, StandingTag, standingText } from "@/components/match/number-axis";
import { MomentsLink } from "@/components/match/situation-watch";
import { InfoPopover } from "@/components/ui";
import { SMALL_SAMPLE, type MechanicsCell, type MechanicsRow } from "@/lib/findings/mechanics-view";
import { situationHref } from "@/lib/findings/situations";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { cellText, copyOf, valueText } from "./copy";

const VERDICT_COLOR = { better: "text-[var(--good)]", within: "text-[var(--text-secondary)]", worse: "text-[var(--mistake)]" } as const;

interface Props {
  /** The main metrics, then the others under their own heading. */
  groups: Array<{ title: string | null; rows: MechanicsRow[] }>;
  matchId: string;
  steamId: string;
  nameOf: Map<string, string>;
  t: TFunction;
  locale: Locale;
}

/**
 * Every metric on the axis of this match's players. Teammates are plain
 * numbers with the best of the team in lime: beside the axis from 1280 px,
 * behind one line below that.
 */
export function MetricTable({ groups, matchId, steamId, nameOf, t, locale }: Props) {
  const shown = groups.filter((g) => g.rows.length > 0);
  const rows = shown.flatMap((g) => g.rows);
  const mates = rows[0]?.mates.map((c) => c.steamId) ?? [];
  const mateHead = (desktop: boolean) =>
    mates.map((id, i) => (
      <th key={id} scope="col" className={cn("p-0", desktop && "w-[76px] max-xl:hidden", desktop && i === 0 && "border-l border-[var(--border)]", desktop && i === mates.length - 1 && "w-[84px] pr-2")}>
        <Link
          href={`/mechanics/${matchId}?player=${id}`}
          scroll={false}
          title={nameOf.get(id)}
          className="block truncate rounded px-1 py-3 text-center text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none max-md:py-3.5 max-md:text-xs"
        >
          {nameOf.get(id)}
        </Link>
      </th>
    ));
  const cellTone = (c: MechanicsCell) =>
    c.small || c.value == null ? "text-[var(--text-tertiary)]" : c.best ? "font-semibold text-[var(--accent-2)]" : "text-[var(--text-secondary)]";
  const mateCells = (row: MechanicsRow, desktop: boolean) =>
    row.mates.map((c, i) => (
      <td
        key={c.steamId}
        title={c.small ? t("raport.mechanika.samples", { n: c.samples }) : undefined}
        className={cn(
          "whitespace-nowrap px-1 text-center font-mono tabular-nums",
          desktop ? "text-sm max-xl:hidden" : "py-2.5 text-[13px]",
          desktop && i === 0 && "border-l border-[var(--border)]",
          desktop && i === row.mates.length - 1 && "pr-3",
          cellTone(c)
        )}
      >
        {cellText(c, row.metric.unit, locale)}
      </td>
    ));

  return (
    <>
      <table className="w-full max-md:block md:table-fixed" aria-label={t("raport.mechanika.table", { name: nameOf.get(steamId) ?? "" })}>
        <thead className="text-[13px] text-[var(--text-tertiary)] max-md:hidden">
          <tr>
            <th scope="col" className="w-[224px] py-2.5 pl-5 text-left font-medium">
              {t("raport.mechanika.colMetric")}
            </th>
            <th scope="col" className="w-[132px] pr-6 text-right font-medium">
              {t("raport.mechanika.colValue")}
            </th>
            <th scope="col" className="font-medium">
              <span className="flex items-center justify-between">
                <span>{t("raport.mechanika.worse")}</span>
                <span className="flex items-center gap-1.5">
                  {t("raport.mechanika.vsMatch")}
                  <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mechanika.vsMatchInfo", { n: SMALL_SAMPLE })}</InfoPopover>
                </span>
                <span>{t("raport.mechanika.better")}</span>
              </span>
            </th>
            <th scope="col" className="w-[116px] pr-5 text-right font-medium">
              {t("raport.mechanika.colPlace")}
            </th>
            {mateHead(true)}
          </tr>
        </thead>
        {shown.map((group) => (
          <tbody key={group.title ?? "main"} className="max-md:block">
            {group.title && (
              <tr className="border-t border-[var(--border)] max-md:block">
                <th scope="rowgroup" colSpan={4} className="px-3 pb-1 pt-4 text-left text-[13px] font-medium text-[var(--text-tertiary)] max-md:block md:px-5">
                  {group.title}
                </th>
                {/* Its own cell: spanning the hidden teammate columns would still reserve their width. */}
                {mates.length > 0 && <td colSpan={mates.length} className="border-l border-[var(--border)] max-xl:hidden" />}
              </tr>
            )}
            {group.rows.map((row) => {
              const { key, unit } = row.metric;
              const { me, axis, standing, situations } = row;
              const { name, info } = copyOf(row.metric, t);
              const text = (v: number) => valueText(v, unit, locale);
              return (
                <tr key={key} className="border-t border-[var(--border)] max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:gap-x-4 max-md:px-3 max-md:py-2.5">
                  <th scope="row" className="text-left align-middle font-normal md:h-12 md:py-1.5 md:pl-5 md:pr-2">
                    <span className="flex items-center gap-1.5 text-[15px] font-semibold leading-tight text-[var(--text-primary)]">
                      {name}
                      <InfoPopover label={t("raport.wspolne.info")}>{info}</InfoPopover>
                    </span>
                    {situations.length > 0 && (
                      <MomentsLink
                        keys={situations}
                        cause={row.cause}
                        href={situationHref(matchId, steamId, situations[0])}
                        label={momentsText(situations.length, row.costly, { t, locale })}
                      />
                    )}
                  </th>
                  <td className="whitespace-nowrap text-right align-middle font-mono tabular-nums md:pr-6">
                    <span className={cn("block text-xl font-semibold leading-6", me.small || me.value == null ? "text-[var(--text-tertiary)]" : row.out === "best" ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
                      {cellText(me, unit, locale)}
                    </span>
                    <span className="block text-xs leading-4 text-[var(--text-tertiary)]">
                      {me.value == null ? "" : unit === "" ? t("raport.mechanika.inMatch") : me.part == null ? t("raport.mechanika.samples", { n: me.samples }) : me.small ? "" : `${me.part}/${me.samples}`}
                    </span>
                  </td>
                  <td className="align-middle max-md:pt-1 md:py-1.5">
                    {axis && <NumberAxis axis={axis} label={`${name}: ${cellText(me, unit, locale)}${standing ? `, ${standingText(standing, t)}` : ""}`} format={text} />}
                  </td>
                  <td className="text-right align-middle md:pr-[14px]">
                    {standing ? (
                      <StandingTag standing={standing} out={row.out} t={t} className="max-md:-mr-1.5" />
                    ) : (
                      <span className="whitespace-nowrap pr-1.5 text-xs text-[var(--text-tertiary)]">{me.value == null ? "" : me.small ? t("raport.mechanika.fewTries") : !axis && t("raport.mechanika.fewPeers")}</span>
                    )}
                    {row.verdict && <span className={cn("block pr-1.5 text-xs", VERDICT_COLOR[row.verdict])}>{t(`raport.mechanika.verdict.${row.verdict}`)}</span>}
                  </td>
                  {mateCells(row, true)}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
      {mates.length > 0 && (
        <MoreRows label={t("raport.mechanika.compareTeam")} preview={mates.map((id) => nameOf.get(id)).join(", ")} className="xl:hidden">
          <table className="w-full table-fixed border-t border-[var(--border)]">
            <thead>
              <tr>
                <td className="w-[96px] md:w-[224px]" />
                {mateHead(false)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.metric.key} className="border-t border-[var(--border)]">
                  <th scope="row" className="py-2.5 pl-3 text-left text-xs font-medium leading-tight text-[var(--text-secondary)] md:pl-5 md:text-sm">
                    {copyOf(row.metric, t).name}
                  </th>
                  {mateCells(row, false)}
                </tr>
              ))}
            </tbody>
          </table>
        </MoreRows>
      )}
    </>
  );
}
