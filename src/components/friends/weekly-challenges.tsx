import { Check, ChevronDown, Cloud, Crosshair, TrendingUp, Users, type LucideIcon } from "lucide-react";
import { UserAvatar } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import type { ChallengeDef, ChallengeGroup, ChallengeProgress } from "@/lib/friends/challenges";
import { formatProgressValue, progressMetric } from "@/lib/progress/metrics";
import { cn } from "@/lib/utils/cn";

export interface ChallengeView {
  def: ChallengeDef;
  mine: ChallengeProgress;
  finishers: Array<{ userId: string; name: string; image: string | null }>;
}

const GROUP_ICON: Record<ChallengeGroup, LucideIcon> = { aim: Crosshair, core: TrendingUp, utility: Cloud, team: Users };
const MAX_FACES = 3;

/** Shut panel: how many of the week's challenges are done. */
export function ChallengesSummary({ challenges }: { challenges: ChallengeView[] }) {
  const done = challenges.filter((c) => c.mine.completed).length;
  return (
    <span className={done > 0 ? "text-[var(--good)]" : "text-[var(--text-secondary)]"}>
      {done}/{challenges.length}
    </span>
  );
}

/** This week's challenges: the metric with its target, matches done, and the week's best result in plain text; green only when completed. Who finished opens on tap. */
export async function WeeklyChallenges({ challenges }: { challenges: ChallengeView[] }) {
  const { t } = await getT();
  return (
    <ul>
      {challenges.map(({ def, mine, finishers }) => {
        const m = progressMetric(def.metric)!;
        const Icon = mine.completed ? Check : GROUP_ICON[def.group];
        const line = (
          <span className="flex items-start gap-2.5">
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", mine.completed ? "text-[var(--good)]" : "text-[var(--text-tertiary)]")} strokeWidth={mine.completed ? 3 : 2} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-tight text-[var(--text-primary)]">
                {t(`progressMetrics.${def.metric}` as MessageKey)}{" "}
                <span className="whitespace-nowrap font-mono [word-spacing:-0.35em]">
                  {m.direction === "higher" ? "≥" : "≤"}&nbsp;{formatProgressValue(m, def.target)}
                </span>
              </span>
              {(mine.best != null || finishers.length > 0) && (
                <span className="mt-1 flex h-7 items-center gap-3 text-[13px] text-[var(--text-secondary)]">
                  {mine.best != null && (
                    <span>
                      {t("friends.challengeBest")} <span className="whitespace-nowrap font-mono [word-spacing:-0.35em]">{formatProgressValue(m, mine.best)}</span>
                    </span>
                  )}
                  {finishers.length > 0 && (
                    <span className="flex items-center gap-1">
                      <Check className="h-4 w-4 text-[var(--good)]" aria-hidden />
                      {finishers.slice(0, MAX_FACES).map((f) => (
                        <UserAvatar key={f.userId} name={f.name} image={f.image} size="sm" className="h-7 w-7" />
                      ))}
                      {finishers.length > MAX_FACES && <span className="font-mono text-xs text-[var(--text-tertiary)]">+{finishers.length - MAX_FACES}</span>}
                      <ChevronDown className="h-4 w-4 text-[var(--text-tertiary)] transition-transform group-open:rotate-180" aria-hidden />
                    </span>
                  )}
                </span>
              )}
            </span>
            <span className="flex shrink-0 flex-col items-end gap-2">
              <span className={cn("whitespace-nowrap text-xs leading-none", mine.completed ? "text-[var(--good)]" : "text-[var(--text-secondary)]")}>
                <span className={cn("font-mono text-xl font-bold leading-none tabular-nums", !mine.completed && "text-[var(--text-primary)]")}>
                  {mine.done}/{mine.needed}
                </span>{" "}
                {t("friends.matchesWord")}
              </span>
              <span className="flex gap-1" role="progressbar" aria-label={t("friends.challengeProgress")} aria-valuemin={0} aria-valuemax={mine.needed} aria-valuenow={mine.done}>
                {Array.from({ length: mine.needed }, (_, k) => (
                  <span
                    key={k}
                    className={cn(
                      "h-1.5 w-6 rounded-full",
                      k < mine.done ? (mine.completed ? "bg-[var(--good)]" : "bg-[var(--accent)]") : "bg-[var(--surface-3)]"
                    )}
                  />
                ))}
              </span>
            </span>
          </span>
        );
        return (
          <li key={def.id} className={cn("border-t border-[var(--divider)] first:border-t-0", mine.completed && "bg-[var(--good-muted)] shadow-[inset_3px_0_0_var(--good)]")}>
            {finishers.length === 0 ? (
              <div className="px-3 py-2.5 sm:px-5">{line}</div>
            ) : (
              <details className="group">
                <summary className="cursor-pointer list-none px-3 py-2.5 focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none sm:px-5 [&::-webkit-details-marker]:hidden">
                  {line}
                </summary>
                <p className="px-3 pb-3 pl-[38px] text-[13px] text-[var(--text-primary)] sm:px-5 sm:pl-[46px]">
                  <span className="text-[var(--text-tertiary)]">{t("friends.challengeFinishers")}:</span>{" "}
                  {[...(mine.completed ? [t("friends.me")] : []), ...finishers.map((f) => f.name)].join(", ")}
                </p>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}
