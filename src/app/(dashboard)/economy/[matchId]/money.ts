import type { Locale } from "@/lib/i18n/config";

/** 850 → "850", 26700 → "26,7k" ("26.7k" in English). */
export function shortMoney(value: number, locale: Locale): string {
  if (Math.abs(value) < 1000) return String(Math.round(value));
  return `${oneDecimal(value / 1000, locale)}k`;
}

/** 3.375 → "3,4" ("3.4" in English). */
export function oneDecimal(value: number, locale: Locale): string {
  const text = (Math.round(value * 10) / 10).toFixed(1);
  return locale === "pl" ? text.replace(".", ",") : text;
}
