import { APP_TIME_ZONE } from "@/lib/utils/formatters";
import { INTL_LOCALE, type Locale } from "@/lib/i18n/config";
import type { MessageKey } from "@/lib/i18n/translate";

/** "/matches" with the map filter and page; page 1 and "every map" stay out of the address. */
export function matchesHref({ map, page }: { map?: string; page?: number }): string {
  const q = new URLSearchParams();
  if (map) q.set("map", map);
  if (page && page > 1) q.set("page", String(page));
  const query = q.toString();
  return query ? `/matches?${query}` : "/matches";
}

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

/** Workers store English messages; the ones a player meets have a short text of their own. */
const KNOWN_ERRORS: [RegExp, MessageKey][] = [
  [/CS:GO demo/i, "matchList.errCsgo"],
  [/not a CS2 demo/i, "matchList.errNotCs2"],
  [/no longer available|replay link is gone/i, "matchList.errGone"],
  [/not ready|not yet available|Demo not found \(404\)|no download_url|Empty demo resource/i, "matchList.errNotReady"],
  [/download failed|R2 GET|fetch failed|larger than/i, "matchList.errDownload"],
  [/stalled/i, "matchList.errStalled"],
];

export function uploadErrorKey(error: string): MessageKey | null {
  return KNOWN_ERRORS.find(([re]) => re.test(error))?.[1] ?? null;
}
