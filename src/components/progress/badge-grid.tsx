"use client";

import {
  Award,
  Crosshair,
  Flame,
  Footprints,
  Goal,
  Medal,
  ShieldCheck,
  Sparkles,
  Star,
  Swords,
  Target,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { BADGE_RULES, type Badge, type BadgeKey } from "@/lib/progress/badges";
import { useT } from "@/lib/i18n/client";
import type { MessageKey, TFunction, TranslateVars } from "@/lib/i18n/translate";
import { formatDate } from "@/lib/utils/formatters";
import { cn } from "@/lib/utils/cn";

const ICON: Record<BadgeKey, LucideIcon> = {
  first_analysis: Sparkles,
  ten_analyses: Medal,
  still_shooter: Footprints,
  fast_stop: Target,
  headhunter: Crosshair,
  clutch_king: ShieldCheck,
  opener: Swords,
  mvp: Star,
  clean_match: Award,
  win_streak: Flame,
  improver: TrendingUp,
  goal_reached: Goal,
};

const R = BADGE_RULES;
/** Numbers in each badge description, from the same rules the badges are checked with. */
const VARS: Partial<Record<BadgeKey, TranslateVars>> = {
  still_shooter: { pct: R.stillShooterMaxPct, n: R.stillShooterMinShots },
  fast_stop: { ms: R.fastStopMaxMs, n: R.fastStopMinSamples },
  headhunter: { pct: R.headhunterMinPct, n: R.headhunterMinKills },
  clutch_king: { n: R.clutchWins },
  opener: { n: R.openerFirstKills },
  mvp: { rating: R.mvpRating.toFixed(2) },
  win_streak: { n: R.winStreak },
  improver: { pct: Math.round(R.improverDrop * 100), n: R.improverWindow },
};

export function BadgeIcon({ badge: b, className }: { badge: Badge; className?: string }) {
  const Icon = ICON[b.key];
  return (
    <span
      aria-hidden
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-lg",
        b.earned ? "bg-[var(--accent-2-muted)] text-[var(--accent-2)]" : "bg-[var(--surface-3)] text-[var(--text-tertiary)]",
        className
      )}
    >
      <Icon className="h-5 w-5" />
    </span>
  );
}

export const badgeTitle = (t: TFunction, key: BadgeKey) => t(`badges.${key}.title` as MessageKey);

/** Every badge on a line: what it is for, then the day it was earned or how close the player is. In the order given. */
export function BadgeList({ badges, className }: { badges: Badge[]; className?: string }) {
  const t = useT();
  return (
    <ul className={cn("-mb-px grid grid-cols-1", className)}>
      {badges.map((b) => (
        <li key={b.key} className="flex min-h-14 min-w-0 items-center gap-3 border-b border-[var(--border)] px-3 py-2.5 sm:px-5">
          <BadgeIcon badge={b} />
          <div className="min-w-0 flex-1">
            <p className={cn("text-sm font-semibold leading-tight", b.earned ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>{badgeTitle(t, b.key)}</p>
            <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">{t(`badges.${b.key}.desc` as MessageKey, VARS[b.key])}</p>
          </div>
          {b.earned ? (
            b.earnedAt && (
              <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                <span className="sr-only">{t("progress.badgeEarnedOn", { date: formatDate(b.earnedAt) })}</span>
                <span aria-hidden>{formatDate(b.earnedAt)}</span>
              </span>
            )
          ) : (
            <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums text-[var(--text-tertiary)]">
              <span className="sr-only">{t("progress.badgeLocked")}: </span>
              {Math.round(b.progress * 100)}%
              <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-full bg-[var(--surface-3)]">
                <span className="block h-full bg-[var(--text-tertiary)]" style={{ width: `${Math.round(b.progress * 100)}%` }} />
              </span>
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
