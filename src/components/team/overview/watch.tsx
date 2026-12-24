import Link from "next/link";
import { Play } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { playlistHref } from "@/lib/replay/playlist";
import type { Moment } from "@/lib/team/overview";

/** Rounds one button plays. */
const MAX = 8;

/** The rounds themselves, one after another in the 2D replay; `moments` newest first. */
export function Watch({ t, locale, title, moments }: { t: TFunction; locale: Locale; title: string; moments: Moment[] }) {
  if (moments.length === 0) return null;
  const n = Math.min(MAX, moments.length);
  const rounds = moments.length > MAX ? t("teamOverview.newest", { n }) : t(`teamOverview.watch.${pluralForm(locale, n)}`, { n });
  return (
    <Link
      href={playlistHref(moments.slice(0, MAX), 0, true)}
      aria-label={t("teamOverview.watchLabel", { title, rounds })}
      className="inline-flex h-8 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-3 font-display text-sm font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
    >
      <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
      {rounds}
    </Link>
  );
}
