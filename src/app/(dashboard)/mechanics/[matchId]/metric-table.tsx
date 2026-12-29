import Link from "next/link";
import { ArrowUp } from "lucide-react";
import { momentsText } from "@/components/match/match-numbers";
import { MoreRows } from "@/components/match/more-rows";
import { Amount, NumberAxis, StandingTag, standingText } from "@/components/match/number-axis";
import { MomentsLink } from "@/components/match/situation-watch";
import { InfoPopover } from "@/components/ui";
import { SMALL_SAMPLE, type MechanicsCell, type MechanicsRow } from "@/lib/findings/mechanics-view";
import { situationHref } from "@/lib/findings/situations";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { cellText, copyOf, valueText } from "./copy";
import { LeadButton, LeadRow, UnlessLead } from "./lead";

const VERDICT_COLOR = { better: "text-[var(--good)]", within: "text-[var(--text-secondary)]", worse: "text-[var(--mistake)]" } as const;

interface Props {
  main: MechanicsRow[];
  other: MechanicsRow[];
  /** Nothing to compare: folded under the rest, or the whole table when there is nothing else. */
  bare: MechanicsRow[];
  matchId: string;
  steamId: string;
  nameOf: Map<string, string>;
  t: TFunction;
  locale: Locale;
}

/** The same in every row: a table of its own under the fold keeps the columns of the one above. */
const COLUMN = {
  name: "md:w-[212px] md:pl-5",
  value: "md:w-[116px] md:pr-6",
  place: "md:w-[116px] md:pr-5",
  mate: "w-[88px] max-xl:hidden",
} as const;

/**
 * Every metric on the axis of this match's players; a row puts its metric on
 * top of the screen. Teammates are plain numbers with the best of the team in
 * lime: beside the axis from 1280 px, behind one line below that.
 */
export function MetricTable({ main, other, bare, matchId, steamId, nameOf, t, locale }: Props) {
  const compared = [...main, ...other];
  const rows = [...compared, ...bare];
  // Nothing to compare at all: the headline has said why, so only the numbers stay.
  const plain = compared.length === 0;
  const mateColumn = plain ? "max-xl:hidden" : COLUMN.mate;
  const mates = rows[0]?.mates.map((c) => c.steamId) ?? [];
  const label = t("raport.mechanika.table", { name: nameOf.get(steamId) ?? "" });
  const mateHead = (desktop: boolean) =>
    mates.map((id, i) => (
      <th key={id} scope="col" className={cn("p-0", desktop && mateColumn, desktop && i === 0 && "border-l border-[var(--border)]")}>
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
          desktop ? cn("text-sm", mateColumn) : "py-2.5 text-[13px]",
          desktop && i === 0 && "border-l border-[var(--border)]",
          cellTone(c)
        )}
      >
        {cellText(c, row.metric.unit, locale)}
      </td>
    ));

  const cells = (row: MechanicsRow) => {
    const { key, unit } = row.metric;
    const { me, axis, standing, situations } = row;
    const { name, info } = copyOf(row.metric, t);
    const quiet = me.small || me.value == null;
    // Lime only when the place says it too; "best of the team" is for the teammates' columns, which carry the key.
    const top = row.out === "best";
    const picks = standing != null && !bare.includes(row);
    return (
      <>
        <th scope="row" className={cn("text-left align-middle font-normal md:h-16 md:py-1.5 md:pr-2 md:group-data-[on=true]/row:shadow-[inset_3px_0_0_var(--accent)]", COLUMN.name)}>
          <span className="flex items-center gap-1.5 text-[15px] font-semibold leading-tight text-[var(--text-primary)]">
            {picks ? <LeadButton metric={key}>{name}</LeadButton> : name}
            <InfoPopover label={t("raport.wspolne.info")}>{info}</InfoPopover>
          </span>
          {situations.length > 0 && (
            <UnlessLead metric={key}>
              <MomentsLink keys={situations} cause={row.cause} href={situationHref(matchId, steamId, situations[0])} label={momentsText(situations.length, row.costly, { t, locale })} />
            </UnlessLead>
          )}
        </th>
        <td className={cn("whitespace-nowrap text-right align-middle font-mono tabular-nums", COLUMN.value)}>
          <span className={cn("block text-xl font-semibold leading-6", quiet ? "text-[var(--text-tertiary)]" : top ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
            <Amount text={cellText(me, unit, locale)} />
          </span>
          <span className="block text-xs leading-4 text-[var(--text-tertiary)]">
            {me.value == null ? "" : unit === "" ? t("raport.mechanika.inMatch") : me.part == null ? t("raport.mechanika.samples", { n: me.samples }) : me.small ? t("raport.mechanika.samples", { n: me.samples }) : `${me.part}/${me.samples}`}
          </span>
        </td>
        {!plain && <td className="align-middle max-md:pt-1 md:py-1">
          {axis && picks && (
            <UnlessLead
              metric={key}
              instead={
                <span className="flex h-9 items-center gap-2 text-[13px] whitespace-nowrap text-[var(--accent-hover)] md:h-[52px] md:justify-center">
                  <ArrowUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {t("raport.mechanika.onTop")}
                </span>
              }
            >
              <NumberAxis axis={axis} label={`${name}: ${cellText(me, unit, locale)}, ${standingText(standing, t)}`} format={(v) => valueText(v, unit, locale)} />
            </UnlessLead>
          )}
        </td>}
        {!plain && <td className={cn("text-right align-middle", COLUMN.place)}>
          {standing ? (
            <StandingTag standing={standing} out={row.out} t={t} />
          ) : (
            <span className="whitespace-nowrap text-xs text-[var(--text-tertiary)]">{me.value == null ? "" : me.small ? t("raport.mechanika.fewTries") : t("raport.mechanika.fewPeers")}</span>
          )}
          {row.verdict && <span className={cn("block text-xs", VERDICT_COLOR[row.verdict])}>{t(`raport.mechanika.verdict.${row.verdict}`)}</span>}
        </td>}
        {mateCells(row, true)}
      </>
    );
  };
  // Phones: name and value, then the axis and a place column as wide in every row, so all axes are equally long.
  const ROW = "border-t border-[var(--border)] max-md:grid max-md:grid-cols-[minmax(0,1fr)_92px] max-md:items-center max-md:gap-x-3 max-md:px-3 max-md:py-2 max-md:data-[on=true]:py-1 max-md:data-[on=true]:shadow-[inset_3px_0_0_var(--accent)]";
  const body = (list: MechanicsRow[], title?: string) =>
    list.length > 0 && (
      <tbody className="max-md:block">
        {title && (
          <tr className="border-t border-[var(--border)] max-md:block">
            <th scope="rowgroup" colSpan={4} className="px-3 pb-1 pt-4 text-left text-[13px] font-medium text-[var(--text-tertiary)] max-md:block md:px-5">
              {title}
            </th>
            {/* Its own cell: spanning the hidden teammate columns would still reserve their width. */}
            {mates.length > 0 && <td colSpan={mates.length} className="border-l border-[var(--border)] max-xl:hidden" />}
          </tr>
        )}
        {list.map((row) =>
          bare.includes(row) ? (
            <tr key={row.metric.key} className={ROW}>
              {cells(row)}
            </tr>
          ) : (
            <LeadRow key={row.metric.key} metric={row.metric.key} className={ROW}>
              {cells(row)}
            </LeadRow>
          )
        )}
      </tbody>
    );

  return (
    <>
      <table className="w-full max-md:block md:table-fixed" aria-label={label}>
        <thead className="text-[13px] text-[var(--text-tertiary)] max-md:hidden">
          <tr>
            <th scope="col" className={cn("py-2.5 text-left font-medium", COLUMN.name)}>
              {t("raport.mechanika.colMetric")}
            </th>
            <th scope="col" className={cn("text-right font-medium", COLUMN.value)}>
              {t("raport.mechanika.colValue")}
            </th>
            {!plain && (
              <>
                <th scope="col" className="font-medium">
                  <span className="flex items-center justify-between">
                    <span>{t("raport.mechanika.worse")}</span>
                    <InfoPopover label={t("raport.mechanika.vsMatch")}>{t("raport.mechanika.vsMatchInfo", { n: SMALL_SAMPLE })}</InfoPopover>
                    <span>{t("raport.mechanika.better")}</span>
                  </span>
                </th>
                <th scope="col" className={cn("text-right font-medium", COLUMN.place)}>
                  {t("raport.mechanika.colPlace")}
                </th>
              </>
            )}
            {mateHead(true)}
          </tr>
        </thead>
        {body(main)}
        {body(other, main.length > 0 ? t("raport.mechanika.other") : undefined)}
        {plain && body(bare)}
      </table>
      {!plain && bare.length > 0 && (
        <MoreRows label={t("raport.mechanika.bare")} preview={bare.map((r) => `${copyOf(r.metric, t).name} ${cellText(r.me, r.metric.unit, locale)}`).join(" · ")}>
          <table className="w-full max-md:block md:table-fixed" aria-label={t("raport.mechanika.bare")}>
            {body(bare)}
          </table>
        </MoreRows>
      )}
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
