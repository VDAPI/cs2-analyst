import Link from "next/link";
import { Check } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { buttonVariants } from "@/components/ui";

interface Props {
  t: TFunction;
  locale: Locale;
  teamId: string;
  /** SteamIDs in the lineup, and how many of them make a team match. */
  roster: number;
  /** The viewer has no SteamID yet, so their own demos don't count. */
  unknownMe: boolean;
  together: number;
  /** The members' own demos: on their way, and analysed without being a team match. */
  uploads: { running: number; notOurs: number };
  rivals: number;
}

/** A new team: three things to do, each ticked off by itself. The first one left is the lime button. */
export function FirstSteps({ t, locale, teamId, roster, unknownMe, together, uploads, rivals }: Props) {
  const form = (n: number) => pluralForm(locale, n);
  const steps = [
    {
      title: t("teamOverview.invite"),
      status: unknownMe ? t("teamOverview.whichPlayer") : t(`teamOverview.inviteCount.${form(roster)}`, { n: roster }),
      done: roster >= 2,
      action: t("teamOverview.inviteAction"),
      href: `/team/${teamId}/settings`,
    },
    {
      title: t("teamOverview.addMatch"),
      status:
        uploads.running > 0
          ? t(`teamOverview.analysing.${form(uploads.running)}`, { n: uploads.running })
          : uploads.notOurs > 0
            ? t(`teamOverview.notYours.${form(uploads.notOurs)}`, { n: uploads.notOurs, min: together })
            : t("teamOverview.matchRule", { n: together }),
      done: false,
      action: t("teamOverview.upload"),
      href: "/upload",
      other: uploads.running === 0 && uploads.notOurs > 0 ? { label: t("teamOverview.fixRoster"), href: `/team/${teamId}/settings` } : undefined,
    },
    {
      title: t("teamOverview.addRival"),
      status: rivals > 0 ? t(`teamOverview.rivalCount.${form(rivals)}`, { n: rivals }) : "",
      done: rivals > 0,
      action: t("teamOverview.open"),
      href: `/team/${teamId}/rivals`,
    },
  ];
  const now = steps.findIndex((s) => !s.done);
  return (
    <section aria-label={t("teamOverview.start")}>
      <header className="flex min-h-12 items-center border-b border-[var(--border)] px-3 sm:px-5">
        <h2 className="font-display text-sm font-semibold uppercase tracking-[0.08em]">{t("teamOverview.start")}</h2>
        <span className="ml-auto font-mono text-sm font-semibold tabular-nums">{t("teamOverview.stepsDone", { n: steps.filter((s) => s.done).length })}</span>
      </header>
      <ol className="divide-y divide-[var(--border)]">
        {steps.map((s, i) => (
          <li key={s.title} className="grid min-h-[76px] grid-cols-[32px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-3 py-3 sm:grid-cols-[32px_minmax(0,1fr)_auto] sm:px-5">
            <span
              className={cn(
                "grid h-8 w-8 place-items-center rounded-full border font-mono text-sm font-semibold",
                s.done ? "border-transparent bg-[var(--good-muted)] text-[var(--good)]" : i === now ? "border-[var(--accent)] text-[var(--text-primary)]" : "border-[var(--border-hover)] text-[var(--text-secondary)]"
              )}
            >
              {s.done ? <Check className="h-4 w-4" aria-hidden /> : i + 1}
            </span>
            <span className="min-w-0">
              <span className="block font-display text-[17px] font-semibold leading-tight">{s.title}</span>
              {s.status && <span className="mt-1 block text-[13px] text-[var(--text-secondary)]">{s.status}</span>}
            </span>
            <span className="flex flex-wrap items-center gap-2 max-sm:col-start-2">
              {s.other && (
                <Link href={s.other.href} className={cn(buttonVariants({ variant: "secondary" }), "h-9 px-4 pointer-coarse:h-11")}>
                  {s.other.label}
                </Link>
              )}
              <Link href={s.href} className={cn(buttonVariants({ variant: i === now ? "cta" : "secondary" }), "h-9 px-4 pointer-coarse:h-11")}>
                {s.action}
              </Link>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
