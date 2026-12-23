import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { InfoPopover } from "@/components/match";
import { cn } from "@/lib/utils/cn";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { MIN_TRIES, type CompareRow, type StatSide } from "@/lib/match/compare";
import { fmtNumber } from "../../../compare-ui";
import { PLAYER_COLORS } from "../../../player-colors";

/** Rows of the "not enough data" group shown before "Show the rest". */
const UNSURE_SHOWN = 4;
/** With more certain differences than this, "similar" starts folded. */
const SIMILAR_OPEN_UPTO = 2;
/** Phones: value, name, value. From md: name, both values, when it gets certain. */
const GRID =
  "grid grid-cols-[96px_minmax(0,1fr)_96px] items-center gap-x-1 md:grid-cols-[minmax(0,1fr)_minmax(0,150px)_minmax(0,150px)] md:gap-x-4";

interface Text {
  t: TFunction;
  locale: Locale;
}

/** Every stat in one of three groups: a certain difference, similar, not enough data. */
export function StatGroups({ rows, names, t, locale }: Text & {
  rows: CompareRow[];
  names: [string, string];
}) {
  const of = (group: CompareRow["group"]) => rows.filter((r) => r.group === group);
  const [a, b, similar, unsure] = [of("a"), of("b"), of("similar"), of("unsure")];
  const certain = a.length + b.length;
  const text = { t, locale };
  const list = (part: CompareRow[]) => part.map((r) => <Row key={r.key} row={r} {...text} />);

  return (
    <div className="px-4 pb-2 md:px-5">
      <div className={cn(GRID, "h-11 text-[13px] font-semibold")}>
        <span className="hidden items-center justify-between gap-2 md:flex">
          <span className="truncate font-display text-[15px] text-[var(--text-primary)]">{!certain && t("raport.porownanie.noneCertain")}</span>
          {info(t)}
        </span>
        <span className="truncate md:text-right" style={{ color: PLAYER_COLORS.p1 }}>{names[0]}</span>
        <span className="flex justify-center md:hidden">{info(t)}</span>
        <span className="truncate text-right" style={{ color: PLAYER_COLORS.p2 }}>{names[1]}</span>
      </div>
      {!certain && (
        <p className="flex min-h-11 items-center border-t border-[var(--border)] font-display text-[15px] font-semibold text-[var(--text-primary)] md:hidden">
          {t("raport.porownanie.noneCertain")}
        </p>
      )}
      {a.length > 0 && <Group title={t("raport.porownanie.groupBetter", { name: names[0] })} count={a.length} open>{list(a)}</Group>}
      {b.length > 0 && <Group title={t("raport.porownanie.groupBetter", { name: names[1] })} count={b.length} open>{list(b)}</Group>}
      {similar.length > 0 && <Group title={t("raport.porownanie.groupSimilar")} count={similar.length} open={certain <= SIMILAR_OPEN_UPTO}>{list(similar)}</Group>}
      {unsure.length > 0 && (
        <Group title={t("raport.porownanie.groupUnsure")} count={unsure.length} open={!certain}>
          {list(unsure.slice(0, UNSURE_SHOWN))}
          {unsure.length > UNSURE_SHOWN && (
            <details className="group/rest">
              <summary className="flex min-h-11 cursor-pointer list-none items-center text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] group-open/rest:hidden [&::-webkit-details-marker]:hidden">
                {t("raport.porownanie.more")} <span className="ml-1.5 font-mono">{unsure.length - UNSURE_SHOWN}</span>
              </summary>
              {list(unsure.slice(UNSURE_SHOWN))}
            </details>
          )}
        </Group>
      )}
    </div>
  );
}

function info(t: TFunction) {
  return (
    <InfoPopover label={t("raport.porownanie.infoLabel")}>
      <span className="grid gap-2">
        {(["infoBetter", "infoSimilar", "infoAfter", "infoSource"] as const).map((k) => (
          <span key={k}>{t(`raport.porownanie.${k}`)}</span>
        ))}
      </span>
    </InfoPopover>
  );
}

function Group({ title, count, open, children }: { title: string; count: number; open: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group border-t border-[var(--border)]">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-display text-[15px] font-semibold text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] [&::-webkit-details-marker]:hidden">
        <span className="truncate">{title}</span>
        <span className="font-mono text-[13px] font-medium text-[var(--text-tertiary)]">{count}</span>
        <ChevronDown className="ml-auto h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="pb-1.5">{children}</div>
    </details>
  );
}

function Row({ row, t, locale }: Text & { row: CompareRow }) {
  return (
    <div className={cn(GRID, "min-h-[46px] py-1")}>
      <div className="order-2 min-w-0 text-center md:order-1 md:text-left">
        <p className="text-[13px] leading-tight text-[var(--text-secondary)] md:text-sm">{t(`raport.porownanie.stat.${row.key}`)}</p>
        {row.matchesNeeded != null && (
          <p className="whitespace-nowrap text-[11px] leading-snug text-[var(--text-tertiary)] md:text-xs">
            <span className="max-md:hidden">{t("raport.porownanie.certain")} </span>
            {t("raport.porownanie.certainAfter", { n: row.matchesNeeded })}
          </p>
        )}
      </div>
      <Value row={row} side="a" t={t} locale={locale} />
      <Value row={row} side="b" t={t} locale={locale} />
    </div>
  );
}

function Value({ row, side, t, locale }: Text & { row: CompareRow; side: "a" | "b" }) {
  const { value, sample } = describe(row, row[side], t, locale);
  const wins = row.group === side;
  const color = wins || row.group === "similar" ? PLAYER_COLORS[side === "a" ? "p1" : "p2"] : "var(--text-secondary)";
  return (
    <p className={cn("flex min-w-0 flex-col", side === "a" ? "order-1 items-start md:order-2 md:items-end" : "order-3 items-end")}>
      <span className={cn("whitespace-nowrap font-mono text-[15px] leading-tight tabular-nums", wins && "font-bold")} style={{ color }}>
        {value}
      </span>
      <span className="block whitespace-nowrap text-[11px] leading-snug text-[var(--text-tertiary)] md:text-xs">{sample}</span>
    </p>
  );
}

/** "36%" over "5 z 14 strzałów", "0,80" over "8 w 10 rundach"; with a handful of tries only the raw "3/6". */
function describe(row: CompareRow, side: StatSide, t: TFunction, locale: Locale): { value: ReactNode; sample: string } {
  if (side.value == null) return { value: "–", sample: t("raport.porownanie.noData") };
  const of = side.tries;
  const noun = t(`raport.porownanie.noun.${row.noun}${of === 1 ? "One" : "Many"}`);
  if (row.unit === "%" && of < MIN_TRIES) return { value: `${side.sum}/${of}`, sample: noun };
  const number = fmtNumber(locale, row.unit === "%" ? side.value * 100 : side.value, row.digits);
  const unit = row.unit === "rate" ? t("raport.porownanie.unitRate") : row.unit === "hp" ? t("raport.porownanie.unitHp") : null;
  return {
    value: (
      <>
        {number}
        {unit ? <span className="ml-1 font-sans text-[11px] font-normal text-[var(--text-tertiary)]">{unit}</span> : row.unit}
      </>
    ),
    sample:
      row.kind === "count"
        ? t(of === 1 ? "raport.porownanie.sampleRound" : "raport.porownanie.sampleRounds", { sum: side.sum, of })
        : t(row.kind === "mean" ? "raport.porownanie.sampleMean" : "raport.porownanie.sampleShare", { sum: side.sum, of, noun }),
  };
}
