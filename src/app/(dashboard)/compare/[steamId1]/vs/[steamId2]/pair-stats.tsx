import { AxisLegend, NumberAxis } from "@/components/match/number-axis";
import { MoreRows } from "@/components/match/more-rows";
import { InfoPopover } from "@/components/ui";
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { compareAxis, fromAxis, MIN_TRIES, type CompareMatch, type CompareRow, type Side } from "@/lib/match/compare";
import { cn } from "@/lib/utils/cn";
import { fmtNumber } from "../../../compare-ui";
import { PLAYER_COLORS } from "../../../player-colors";

/** More matches than this is as good as never: the number would only pretend to know. */
const FAR = 30;

const colorOf = (side: Side) => PLAYER_COLORS[side === "a" ? "p1" : "p2"];
const isCertain = (row: CompareRow) => row.group === "a" || row.group === "b";

interface Text {
  t: TFunction;
  locale: Locale;
}

/** Both players on one axis per stat, the clearest difference first, everyone else of their matches behind them. */
export function PairStats({ rows, crowd, names, matches, shown, ...text }: Text & {
  rows: CompareRow[];
  crowd: CompareMatch[][];
  names: [string, string];
  /** How many matches of each are counted here; null = the shared ones only. */
  matches: [string, string] | null;
  /** Rows above "The rest"; every certain difference is always above. */
  shown: number;
}) {
  const { t } = text;
  const certain = rows.filter(isCertain).length;
  const [first, second] = names.map((name, i) => (matches ? `${name} (${matches[i]})` : name));
  const top = Math.max(shown, certain);
  const list = (part: CompareRow[]) => (
    <ul className="grid grid-cols-1 gap-x-12 px-3 pb-2 sm:px-5 lg:grid-cols-2">
      {part.map((row) => (
        <Line key={row.key} row={row} crowd={crowd} names={names} {...text} />
      ))}
    </ul>
  );
  const rest = rows.slice(top);
  const missing = rows.some((r) => r.matchesNeeded != null);
  return (
    <div>
      <div className="flex items-center gap-x-6 gap-y-1.5 border-b border-[var(--border)] px-3 py-2 max-lg:flex-wrap sm:px-5">
        <p className="flex shrink-0 flex-wrap items-baseline gap-x-2 text-[13px] text-[var(--text-secondary)] max-lg:w-full">
          <b className="text-sm font-semibold text-[var(--text-primary)]">
            {t("raport.porownanie.certainCount")}{" "}
            <span className="font-mono tabular-nums [word-spacing:-0.35em]">{t("raport.porownanie.of", { n: certain, of: rows.length })}</span>
          </b>
          {missing && <span>{t(`raport.porownanie.${certain > 0 ? "needMore" : "fewMatches"}`)}</span>}
        </p>
        <AxisLegend name={first} rival={second} crowd t={t} className="flex-1 lg:justify-end" />
        <InfoPopover label={t("raport.porownanie.infoLabel")}>
          <span className="grid gap-2">
            {(["infoAxis", "infoBetter", "infoSimilar", "infoAfter", "infoCostly", "infoSource"] as const).map((k) => (
              <span key={k}>{t(`raport.porownanie.${k}`)}</span>
            ))}
          </span>
        </InfoPopover>
      </div>
      {list(rows.slice(0, top))}
      {rest.length > 0 && (
        <MoreRows label={t("raport.porownanie.more")} count={rest.length} preview={rest.map((r) => t(`raport.porownanie.stat.${r.key}`)).join(", ")}>
          {list(rest)}
        </MoreRows>
      )}
    </div>
  );
}

function Line({ row, crowd, names, t, locale }: Text & { row: CompareRow; crowd: CompareMatch[][]; names: [string, string] }) {
  const axis = compareAxis(row, crowd);
  const number = (value: number) => numberText(row, value, locale);
  const name = t(`raport.porownanie.stat.${row.key}`);
  return (
    <li className="min-w-0 border-b border-[var(--divider)] py-3 last:border-b-0 lg:[&:nth-last-child(2):nth-child(odd)]:border-b-0">
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-[15px] font-semibold text-[var(--text-primary)]">{name}</span>
        <Certainty row={row} t={t} locale={locale} />
      </p>
      <div className="mt-1 grid grid-cols-[76px_minmax(0,1fr)_76px] items-start gap-x-3">
        <Value row={row} side="a" t={t} locale={locale} />
        {axis ? (
          <NumberAxis
            axis={axis}
            rival={axis.rival}
            crowd
            label={`${name}: ${names[0]} ${number(row.a.value!)}, ${names[1]} ${number(row.b.value!)}`}
            format={(v) => number(fromAxis(row, v))}
          />
        ) : (
          <Split row={row} />
        )}
        <Value row={row} side="b" t={t} locale={locale} />
      </div>
    </li>
  );
}

/** Too few others to stand among: just the two values against each other. */
function Split({ row }: { row: CompareRow }) {
  return (
    <span aria-hidden className="mt-[11px] flex h-1.5 gap-0.5">
      {(["a", "b"] as const).map((side) => !!row[side].value && <i key={side} className="h-full rounded-full" style={{ flexGrow: row[side].value, background: colorOf(side) }} />)}
    </span>
  );
}

/** How sure the difference is; coloured only when it is. */
function Certainty({ row, t, locale }: Text & { row: CompareRow }) {
  if (isCertain(row)) {
    return <span className="shrink-0 rounded bg-[var(--accent-2-muted)] px-1.5 py-0.5 text-xs font-semibold text-[var(--accent-2)]">{t("raport.porownanie.certain")}</span>;
  }
  const left = (row.matchesNeeded ?? row.matches) - row.matches;
  const few = row.a.tries < MIN_TRIES || row.b.tries < MIN_TRIES;
  return (
    <span className="shrink-0 text-xs text-[var(--text-tertiary)]">
      {row.group === "similar"
        ? t("raport.porownanie.similar")
        : few
          ? t("raport.porownanie.tooFew")
          : left > 0 && left <= FAR
            ? t(`raport.porownanie.certainAfter.${pluralForm(locale, left)}`, { n: left })
            : t("raport.porownanie.far")}
    </span>
  );
}

const numberText = (row: CompareRow, value: number, locale: Locale) =>
  `${fmtNumber(locale, row.unit === "%" ? value * 100 : value, row.digits)}${row.unit === "%" || row.unit === "°" ? row.unit : ""}`;

function Value({ row, side, t, locale }: Text & { row: CompareRow; side: Side }) {
  const { value, sum, tries } = row[side];
  // A handful of tries is not a percentage yet.
  const raw = row.unit === "%" && tries < MIN_TRIES;
  const sample =
    value == null
      ? t("raport.porownanie.noData")
      : row.unit === "%"
        ? raw ? null : `${sum}/${tries}`
        : row.kind !== "mean"
          ? t("raport.porownanie.total", { n: sum })
          : row.noun === "duels"
            ? t("raport.mechanika.samples", { n: tries })
            : null;
  return (
    <p className={cn("whitespace-nowrap", side === "b" && "text-right")}>
      <span className={cn("block font-mono text-lg leading-7 tabular-nums", row.group === side ? "font-bold" : "font-semibold")} style={{ color: colorOf(side) }}>
        {value == null ? "–" : raw ? `${sum}/${tries}` : numberText(row, value, locale)}
      </span>
      {sample && <span className={cn("block text-xs leading-4 text-[var(--text-tertiary)]", row.unit === "%" && value != null && "font-mono")}>{sample}</span>}
    </p>
  );
}
