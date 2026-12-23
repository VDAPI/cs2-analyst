import { Panel } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { formatProgressValue } from "@/lib/progress/format";
import { metricLabel } from "@/lib/progress/labels";
import type { PublicFormMetric } from "@/lib/progress/public-profile";
import { ProfileLine } from "./profile-line";

/** Neutral aim numbers: a value and its line per metric, no trends or verdicts. */
export async function ProfileAim({ metrics }: { metrics: PublicFormMetric[] }) {
  const { t } = await getT();
  return (
    <Panel
      id="profile.aim"
      title={t("profile.aim")}
      summary={metrics.filter((m) => m.enough).map((m) => (
        <span key={m.key}>{formatProgressValue(m, m.value)}</span>
      ))}
    >
      {/* Three shared rows (name, value, line), so the values line up and stay by their names in a stretched panel. */}
      <ul className="grid grow grid-cols-3 grid-rows-[auto_auto_1fr]">
        {metrics.map((m) => {
          const label = metricLabel(t, m.key);
          return (
            <li key={m.key} className="row-span-3 grid min-w-0 grid-rows-subgrid border-r border-[var(--border)] px-3 py-3 last:border-r-0 sm:px-5">
              <span className="text-xs leading-snug text-[var(--text-secondary)] sm:text-[13px]">
                {label}
                {m.direction === "lower" && (
                  <InfoPopover label={t("profile.metricInfo", { name: label })} className="-my-1 ml-1">
                    {t("profile.lowerBetter")}
                  </InfoPopover>
                )}
              </span>
              {m.enough ? (
                <>
                  <span className="mb-1.5 pt-1 font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)] sm:text-[26px]">
                    {formatProgressValue(m, m.value)}
                  </span>
                  <ProfileLine width={130} metric={m} label={t("progress.chartLabel", { metric: label, n: m.points.length })} />
                </>
              ) : (
                <span className="row-span-2 pt-2 text-sm text-[var(--text-tertiary)]">{t("profile.few")}</span>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
