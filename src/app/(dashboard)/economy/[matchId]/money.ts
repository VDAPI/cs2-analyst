import type { Locale } from "@/lib/i18n/config";

/** 850 → "850", 26700 → "26,7k" ("26.7k" in English). */
export function shortMoney(value: number, locale: Locale): string {
  if (Math.abs(value) < 1000) return String(Math.round(value));
  const k = (Math.round(value / 100) / 10).toFixed(1);
  return `${locale === "pl" ? k.replace(".", ",") : k}k`;
}
