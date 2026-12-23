import { APP_TIME_ZONE } from "@/lib/utils/formatters";
import type { MatchRow } from "@/lib/library";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/config";

/** "/matches" with the map filter and page; page 1 and "every map" stay out of the address. */
export function matchesHref({ map, page }: { map?: string; page?: number }): string {
  const q = new URLSearchParams();
  if (map) q.set("map", map);
  if (page && page > 1) q.set("page", String(page));
  const query = q.toString();
  return query ? `/matches?${query}` : "/matches";
}

/** The replay opens from the stored data, or by reading a demo that is still here. */
export const canReplay = (row: Pick<MatchRow, "replayStored" | "demo">): boolean => row.replayStored || row.demo !== "deleted";

type Param = string | string[] | undefined;

/** Map filter and page from the address; anything else is ignored. */
export function matchesParams(params: { map?: Param; page?: Param }): { map?: string; page: number } {
  const map = typeof params.map === "string" && /^[a-z0-9_]{1,40}$/i.test(params.map) ? params.map : undefined;
  const page = Number(params.page);
  return { map, page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
}

/** "21 gru", with the year only when it isn't this one. */
export function rowDate(iso: string, locale: Locale, now: Date = new Date()): string {
  const d = new Date(iso);
  const year = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: APP_TIME_ZONE, year: "numeric" });
  return d.toLocaleDateString(INTL_LOCALE[locale], {
    timeZone: APP_TIME_ZONE,
    day: "numeric",
    month: "short",
    ...(year(d) === year(now) ? {} : { year: "numeric" }),
  });
}

/** "21 gru, 18:09". */
export function rowDateTime(iso: string, locale: Locale): string {
  return new Date(iso).toLocaleString(INTL_LOCALE[locale], {
    timeZone: APP_TIME_ZONE,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** A waiting time worth showing: 5 s steps up to a minute, 10 s steps up to two, then minutes. */
export function waitParts(seconds: number): { unit: "seconds" | "minutes"; n: number } {
  if (seconds > 120) return { unit: "minutes", n: Math.round(seconds / 60) };
  const step = seconds <= 60 ? 5 : 10;
  return { unit: "seconds", n: Math.max(step, Math.ceil(seconds / step) * step) };
}
