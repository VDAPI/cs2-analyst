import type { Locale } from "@/lib/i18n/config";
import { APP_TIME_ZONE } from "@/lib/utils/formatters";

/** "1,18" in Polish, "1.18" in English. */
export const makeNum = (locale: Locale) => (v: number, digits = 0) =>
  v.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
export type Num = ReturnType<typeof makeNum>;

const day = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "2-digit", timeZone: APP_TIME_ZONE });
/** "21.12" */
export const shortDay = (d: Date) => day.format(d);
