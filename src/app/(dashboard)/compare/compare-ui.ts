/** Server side only: translate.ts carries every dictionary. */
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";

/** "1 mecz", "3 mecze", "5 meczów". */
export function matchesLabel(t: TFunction, locale: Locale, n: number): string {
  const form = { one: "matchesOne", few: "matchesFew", many: "matchesMany" } as const;
  return t(`raport.porownanie.${form[pluralForm(locale, n)]}`, { n });
}

/** Fixed decimals in the reader's language: "0,80" / "0.80". */
export function fmtNumber(locale: Locale, value: number, digits: number): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}
