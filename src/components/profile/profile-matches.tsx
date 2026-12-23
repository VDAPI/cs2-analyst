import { Panel } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { formatProgressValue } from "@/lib/progress/format";
import type { PublicMatch } from "@/lib/progress/public-profile";
import { formatDate, formatShortDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";
import { BAR_FROM_RATING, RESULT_TONE, ratingShare } from "./result-tone";

const RATING = { unit: "", decimals: 2 };

/**
 * The last matches as one bar chart: a tile per match, oldest → newest like
 * every line of the profile, as high as its rating. Never links to a report;
 * the map only with consent (it then takes the place of the date).
 */
export async function ProfileMatches({ matches }: { matches: PublicMatch[] }) {
  const { t } = await getT();
  const ordered = [...matches].reverse();
  const ratings = matches.map((m) => m.rating);
  // Without the maps the tiles already say everything the table would.
  const withMaps = matches.some((m) => m.map);
  const count = (r: PublicMatch["result"]) => matches.filter((m) => m.result === r).length;
  return (
    <Panel
      id="profile.matches"
      title={t("profile.matches")}
      summary={
        <span>
          <span className="text-[var(--accent-2)]">{count("W")}</span>:{count("L")}
        </span>
      }
      actions={
        <InfoPopover label={withMaps ? t("profile.matchesInfo") : t("profile.metricInfo", { name: t("profile.matches") })} className="ml-auto">
          <p>{t("profile.matchesHow", { from: formatProgressValue(RATING, BAR_FROM_RATING) })}</p>
          {withMaps && (
            <table className="mt-1.5 w-full font-mono text-xs tabular-nums text-[var(--text-secondary)]">
              <tbody>
                {ordered.map((m, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap py-0.5 pr-3">{formatDate(m.date)}</td>
                    <td className="pr-3 font-sans">{m.map && mapDisplayName(m.map)}</td>
                    <td className="pr-3 text-right">
                      {m.own}:{m.opp}
                    </td>
                    <td className="text-right text-[var(--text-primary)]">{formatProgressValue(RATING, m.rating)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </InfoPopover>
      }
      bodyClassName="@container"
    >
      <ol className="-mb-px -mr-px grid grow auto-rows-fr grid-cols-5 overflow-hidden @[44rem]:grid-cols-10">
        {ordered.map((m, i) => (
          <li key={i} className="flex min-w-0 flex-col items-center gap-0.5 border-b border-r border-[var(--border)] px-1 pb-2.5 text-center">
            <span aria-hidden className="relative mb-1.5 min-h-12 w-full grow border-b border-[var(--border)]">
              <span
                className={cn("absolute bottom-0 left-1/2 w-1/2 max-w-10 -translate-x-1/2 rounded-t-[3px]", RESULT_TONE[m.result])}
                style={{ height: `${Math.max(4, Math.round(ratingShare(m.rating, ratings) * 92))}%` }}
              />
            </span>
            <span
              className={cn(
                "font-mono text-[15px] font-bold tabular-nums sm:text-lg",
                m.result === "W" ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]"
              )}
            >
              {m.own}:{m.opp}
            </span>
            <span className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">
              {formatProgressValue(RATING, m.rating)}
            </span>
            <span className="max-w-full truncate text-xs text-[var(--text-secondary)]">
              {m.map ? mapDisplayName(m.map) : formatShortDate(m.date)}
            </span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
