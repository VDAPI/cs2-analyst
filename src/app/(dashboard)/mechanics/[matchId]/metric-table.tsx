import Link from "next/link";
import { Play } from "lucide-react";
import { InfoPopover, buttonVariants } from "@/components/ui";
import { causeAdvice } from "@/lib/findings/causes";
import { PRO_BAND, SMALL_SAMPLE, type MechanicsCell, type MechanicsRow } from "@/lib/findings/mechanics-view";
import { situationHref } from "@/lib/findings/situations";
import { formatNormValue } from "@/lib/norms/view";
import { pl } from "@/lib/i18n/messages/pl";
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { Fold } from "./fold";

const M = pl.raport.mechanika.metric;
const OF = pl.raport.mechanika.of;

const VERDICT_COLOR = { better: "var(--good)", within: "var(--good)", worse: "var(--mistake)" } as const;

interface Props {
  rows: MechanicsRow[];
  /** Key of the row to single out. */
  farthest?: string | null;
  matchId: string;
  steamId: string;
  nameOf: Map<string, string>;
  t: TFunction;
  locale: Locale;
}

/** Value, tries and place against pros. Teammates sit beside it from 1280 px and behind one toggle below. */
export function MetricTable({ rows, farthest = null, matchId, steamId, nameOf, t, locale }: Props) {
  /** Our short name and definition; a metric this screen doesn't know keeps the analysis' own label. */
  const copyOf = ({ key, label, hint }: MechanicsRow["metric"]) =>
    key in M
      ? { name: t(`raport.mechanika.metric.${key as keyof typeof M}.name`), info: t(`raport.mechanika.metric.${key as keyof typeof M}.info`) }
      : { name: label, info: hint };
  const fmt = (v: number | null, unit: string) => {
    const text = formatNormValue(v, unit);
    return locale === "pl" ? text.replace(".", ",") : text;
  };
  /** A rate over a handful of tries reads as "2/9", not as a percentage. */
  const valueOf = (c: MechanicsCell, unit: string) => (c.small && c.value != null && c.part != null ? `${c.part}/${c.samples}` : fmt(c.value, unit));

  const mates = rows[0]?.mates.map((c) => c.steamId) ?? [];
  const mateHead = (desktop: boolean) => mates.map((id, i) => (
    <th key={id} scope="col" className={cn("p-0", desktop && "w-[72px] max-xl:hidden", desktop && i === 0 && "border-l border-[var(--border)]")}>
      <Link
        href={`/mechanics/${matchId}?player=${id}`}
        scroll={false}
        title={nameOf.get(id)}
        className="block truncate rounded px-1 py-3 text-center text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] max-md:py-3.5 max-md:text-xs"
      >
        {nameOf.get(id)}
      </Link>
    </th>
  ));
  const mateCells = (row: MechanicsRow, className?: string) =>
    row.mates.map((c, i) => (
      <td key={c.steamId} className={cn("px-1.5 py-2 text-center align-middle", i === 0 && "xl:border-l xl:border-[var(--border)]", className)}>
        <span title={c.small ? t("raport.mechanika.samples", { n: c.samples }) : undefined} className={cn("block whitespace-nowrap font-mono text-[13px] tabular-nums", c.small || c.value == null ? "text-[var(--text-tertiary)]" : "text-[var(--text-primary)]")}>
          {valueOf(c, row.metric.unit)}
        </span>
        {c.pos != null && <Scale row={row} cell={c} mini />}
      </td>
    ));

  return (
    <>
      <table className="w-full max-md:block md:table-fixed" aria-label={t("raport.mechanika.table", { name: nameOf.get(steamId) ?? "" })}>
        <thead className="text-[13px] text-[var(--text-tertiary)] max-md:block">
          <tr className="max-md:block">
            <th scope="col" className="w-[212px] py-3 pl-5 text-left font-medium max-md:hidden">
              {t("raport.mechanika.colMetric")}
            </th>
            <th scope="col" className="w-[118px] text-left font-medium max-md:hidden">
              {t("raport.mechanika.colValue")}
            </th>
            <th scope="col" className="font-medium max-md:block max-md:px-4 max-md:pb-2 max-md:pt-3 md:pr-6">
              <span className="flex items-center justify-between">
                <span>{t("raport.mechanika.worse")}</span>
                <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                  {t("raport.mechanika.vsPro")}
                  <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mechanika.vsProInfo", { n: SMALL_SAMPLE })}</InfoPopover>
                </span>
                <span>{t("raport.mechanika.better")}</span>
              </span>
            </th>
            {mateHead(true)}
          </tr>
        </thead>
        <tbody className="max-md:block">
          {rows.map((row) => {
            const { key, unit } = row.metric;
            const { me, pro, cause, situations } = row;
            const { name, info } = copyOf(row.metric);
            const first = key === farthest;
            const n = situations.length;
            const link = n > 0 && {
              href: situationHref(matchId, steamId, situations[0].key),
              text: t(`raport.mechanika.costly${{ one: "One", few: "Few", many: "Many" }[pluralForm(locale, n)] as "One" | "Few" | "Many"}`, { n }),
            };
            return (
              <tr
                key={key}
                className={cn(
                  "border-t border-[var(--border)] max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:px-4 max-md:py-2.5",
                  first && "bg-[var(--surface-2)]"
                )}
              >
                <th scope="row" className={cn("text-left align-middle font-normal md:pl-5 md:pr-3", first ? "md:py-4" : "md:py-1.5")}>
                  {first && <span className="label-overline mb-1 block text-[var(--warning)]">{t("raport.mechanika.farthest")}</span>}
                  <span className="flex items-center gap-2 text-[15px] font-semibold leading-tight text-[var(--text-primary)]">
                    {name}
                    <InfoPopover label={t("raport.wspolne.info")}>{info}</InfoPopover>
                  </span>
                  {first && (
                    <span className="mt-1 block text-[13px] leading-snug text-[var(--text-secondary)]">
                      {t(cause ? causeAdvice(cause) : "raport.mechanika.aimFirst")}
                    </span>
                  )}
                  {!first && link && <MomentsLink {...link} />}
                </th>
                <td className="align-middle max-md:text-right">
                  <span
                    className={cn(
                      "block whitespace-nowrap font-mono text-xl font-semibold leading-tight tracking-tight tabular-nums",
                      first && "md:text-[28px]",
                      me.small || me.value == null ? "text-[var(--text-tertiary)]" : "text-[var(--text-primary)]"
                    )}
                  >
                    {valueOf(me, unit)}
                  </span>
                  <span className="block whitespace-nowrap text-xs text-[var(--text-tertiary)]">
                    {me.value == null ? null : unit === "" ? (
                      t("raport.mechanika.inMatch")
                    ) : me.part == null ? (
                      t("raport.mechanika.samples", { n: me.samples })
                    ) : (
                      <>
                        {!me.small && (
                          <span className="font-mono">
                            {me.part}/{me.samples}
                          </span>
                        )}{" "}
                        {key in OF && t(`raport.mechanika.of.${key as keyof typeof OF}`)}
                      </>
                    )}
                  </span>
                </td>
                <td className="align-middle max-md:col-span-2 max-md:pt-1 md:py-2 md:pr-6">
                  {pro && (
                    <>
                      <Scale row={row} cell={me} />
                      <p className="relative mt-1 flex h-4 items-center justify-center gap-1.5 whitespace-nowrap font-mono text-xs text-[var(--text-tertiary)]">
                        <span className="text-[var(--text-secondary)]">
                          {pro.measured ? "" : "≈"}
                          {fmt(pro.p50, unit)}
                        </span>
                        <span>
                          {digits(fmt(pro.p25, unit))}–{digits(fmt(pro.p75, unit))}
                        </span>
                        {row.verdict && (
                          <span className="absolute left-0 font-sans font-medium" style={{ color: VERDICT_COLOR[row.verdict] }}>
                            {t(`raport.mechanika.verdict.${row.verdict}`)}
                          </span>
                        )}
                      </p>
                    </>
                  )}
                  {first && link && (
                    <Link href={link.href} className={cn(buttonVariants({ variant: "cta", size: "sm" }), "mt-2 max-md:w-full max-md:text-sm")}>
                      <Play className="h-3 w-3 fill-current" aria-hidden />
                      {link.text}
                    </Link>
                  )}
                </td>
                {mateCells(row, "max-xl:hidden")}
              </tr>
            );
          })}
        </tbody>
      </table>
      {mates.length > 0 && (
        <Fold label={t("raport.mechanika.compareTeam")} className="border-t border-[var(--border)] xl:hidden">
          <table className="w-full table-fixed">
            <thead>
              <tr>
                <td className="w-[88px] md:w-[212px]" />
                {mateHead(false)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.metric.key} className="border-t border-[var(--border)]">
                  <th scope="row" className="py-2.5 pl-4 text-left text-xs font-medium leading-tight text-[var(--text-secondary)] md:pl-5 md:text-sm">
                    {copyOf(row.metric).name}
                  </th>
                  {mateCells(row)}
                </tr>
              ))}
            </tbody>
          </table>
        </Fold>
      )}
    </>
  );
}

const digits = (s: string) => s.replace(/[^\d.,–-]/g, "");

/** The pro range is the same light field in every row, so the column reads top to bottom. */
function Scale({ row, cell, mini = false }: { row: MechanicsRow; cell: MechanicsCell; mini?: boolean }) {
  const color = cell.small ? "var(--text-tertiary)" : row.verdict && !mini ? VERDICT_COLOR[row.verdict] : "var(--accent-hover)";
  return (
    <span aria-hidden className={cn("relative block", mini ? "mx-auto mt-1.5 h-1.5 w-12" : "h-5")}>
      <span className={cn("absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-full bg-[var(--surface-3)]", mini ? "h-[3px]" : "h-1.5")} />
      <span
        className={cn("absolute top-1/2 -translate-y-1/2 rounded-[3px]", mini ? "h-[5px] bg-[var(--text-disabled)]" : "h-4 border border-[var(--border-active)] bg-[var(--accent-muted)]")}
        style={{ left: `${PRO_BAND.from}%`, width: `${PRO_BAND.to - PRO_BAND.from}%` }}
      />
      {!mini && row.pro && <span className="absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-[var(--accent)]" style={{ left: `${row.pro.p50Pos}%` }} />}
      {cell.pos != null && (
        <span
          className={cn("absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full", mini ? "h-1.5 w-1.5" : "h-4 w-4 border-[3px] ring-2 ring-[var(--surface-1)]")}
          style={{ left: `${cell.pos}%`, borderColor: color, background: cell.small && !mini ? "var(--surface-1)" : color }}
        />
      )}
    </span>
  );
}

function MomentsLink({ href, text }: { href: string; text: string }) {
  return (
    <Link
      href={href}
      className="mt-0.5 inline-flex items-center gap-1.5 whitespace-nowrap rounded text-[13px] text-[var(--accent-hover)] hover:underline focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] max-md:min-h-11"
    >
      <Play className="h-2.5 w-2.5 shrink-0 fill-current" aria-hidden />
      {text}
    </Link>
  );
}
