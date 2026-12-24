import Link from "next/link";
import { Play } from "lucide-react";
import { AxisLegend, NumberAxis, StandingTag, standingText } from "@/components/match/number-axis";
import { momentsText } from "@/components/match/match-numbers";
import { InfoPopover, buttonVariants } from "@/components/ui";
import { causeAdvice, causeName, type Cause } from "@/lib/findings/causes";
import type { MechanicsRow } from "@/lib/findings/mechanics-view";
import { situationHref, type Situation } from "@/lib/findings/situations";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { copyOf, triesOf, valueText } from "./copy";

/**
 * The one strong point of the screen: the number that stands out the most in
 * this match (the weakest, or the best when nothing is weak), what to do about
 * it and the moments behind it.
 */
export function Spotlight({
  row,
  name: player,
  matchId,
  steamId,
  clip,
  t,
  locale,
}: {
  row: MechanicsRow;
  /** The player's nickname. */
  name: string;
  matchId: string;
  steamId: string;
  /** A 2D frame of one of the moments. */
  clip: React.ReactNode;
  t: TFunction;
  locale: Locale;
}) {
  const { me, axis, standing, out, cause } = row;
  const situations = out === "worst" ? row.situations : [];
  const { key, unit } = row.metric;
  const { name, info } = copyOf(row.metric, t);
  const text = (v: number | null) => valueText(v, unit, locale);
  const weak = out === "worst";
  // The other end of the line: who to look at.
  const top = axis?.others.at(-1);
  return (
    <section aria-label={name} className={cn("grid border-b border-[var(--border)]", clip && "lg:grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)]")}>
      <div className="flex min-w-0 flex-col gap-3 px-3 py-4 sm:px-5 sm:py-5">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p className={cn("label-overline", weak ? "text-[var(--warning)]" : out ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]")}>
              {t(weak ? "raport.mechanika.numbers.worst" : out ? "raport.mechanika.numbers.best" : "raport.mechanika.highest")}
            </p>
            <h2 className="mt-0.5 flex items-center gap-2 font-display text-2xl font-semibold leading-tight">
              {name}
              <InfoPopover label={t("raport.wspolne.info")}>{info}</InfoPopover>
            </h2>
          </div>
          {standing && <StandingTag standing={standing} out={out} t={t} className="px-2.5 py-1 text-base" />}
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <span className="whitespace-nowrap font-mono text-[56px] font-bold leading-none tracking-[-0.04em] tabular-nums">{text(me.value)}</span>
          <span className="pb-1 text-sm text-[var(--text-secondary)]">
            {me.part != null ? (
              <>
                <span className="font-mono">
                  {me.part}/{me.samples}
                </span>{" "}
                {triesOf(key, t)}
              </>
            ) : (
              t("raport.mechanika.samples", { n: me.samples })
            )}
          </span>
          <p className="pb-1 text-[15px] font-medium text-[var(--text-primary)] max-sm:w-full sm:ml-auto">
            {weak ? t(cause ? causeAdvice(cause) : "raport.mechanika.aimFirst") : t(out ? "raport.mechanika.nothingWeak" : "raport.mechanika.numbers.level")}
          </p>
        </div>
        {axis && standing && (
          <div>
            <NumberAxis axis={axis} large label={`${name}: ${text(me.value)}, ${standingText(standing, t)}`} format={text} />
            <p className="mt-1 flex justify-between gap-3 text-xs text-[var(--text-tertiary)]">
              <span>{t("raport.mechanika.worse")}</span>
              {top && top.pos > (axis.me ?? 0) ? (
                <span className="truncate">
                  {t("raport.mechanika.topPlayer")} <span className="text-[var(--text-secondary)]">{top.name}</span> <span className="font-mono text-[var(--text-secondary)]">{text(top.value)}</span>
                </span>
              ) : (
                <span>{t("raport.mechanika.better")}</span>
              )}
            </p>
          </div>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2">
          {situations.length > 0 && (
            <Link href={situationHref(matchId, steamId, situations[0])} className={cn(buttonVariants({ variant: "cta" }), "h-11 max-sm:w-full lg:h-10")}>
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
              {momentsText(situations.length, row.costly, { t, locale })}
            </Link>
          )}
          <AxisLegend name={player} pro={!!axis?.pro} t={t} />
        </div>
      </div>
      {clip && <div className="flex min-w-0 flex-col border-[var(--border)] max-lg:border-t lg:border-l [&>*]:grow">{clip}</div>}
    </section>
  );
}

/** The opening when no number stands out but some mistakes cost something: the most frequent one and its clip. */
export function MomentSpotlight({
  cause,
  moments,
  allCostly,
  matchId,
  steamId,
  clip,
  t,
  locale,
}: {
  cause: Cause;
  /** Its costly situations, in time order. */
  moments: Situation[];
  allCostly: number;
  matchId: string;
  steamId: string;
  clip: React.ReactNode;
  t: TFunction;
  locale: Locale;
}) {
  return (
    <section aria-label={t(causeName(cause))} className="grid border-b border-[var(--border)] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)]">
      <div className="flex min-w-0 flex-col gap-4 px-3 py-4 sm:px-5 sm:py-5">
        <div>
          <p className="label-overline text-[var(--mistake)]">{t("raport.mechanika.costlyMistake")}</p>
          <h2 className="mt-0.5 font-display text-2xl font-semibold leading-tight">{t(causeName(cause))}</h2>
        </div>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
          <span className="font-mono text-[56px] font-bold leading-none tabular-nums text-[var(--mistake)]">{moments.length}</span>
          <span className="pb-1 text-sm text-[var(--text-secondary)]">{t("raport.mechanika.ofCostly", { n: allCostly })}</span>
          <p className="pb-1 text-[15px] font-medium max-sm:w-full sm:ml-auto">{t(causeAdvice(cause))}</p>
        </div>
        <p className="text-sm text-[var(--text-secondary)]">{t("raport.mechanika.numbers.level")}</p>
        <Link href={situationHref(matchId, steamId, moments[0].key)} className={cn(buttonVariants({ variant: "cta" }), "mt-auto h-11 self-start max-sm:w-full lg:h-10")}>
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
          {momentsText(moments.length, true, { t, locale })}
        </Link>
      </div>
      <div className="flex min-w-0 flex-col border-[var(--border)] max-lg:border-t lg:border-l [&>*]:grow">{clip}</div>
    </section>
  );
}
