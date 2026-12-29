import Link from "next/link";
import { Play } from "lucide-react";
import { Amount, AxisLegend, NumberAxis, StandingTag, standingText } from "@/components/match/number-axis";
import { momentsText } from "@/components/match/match-numbers";
import { InfoPopover, buttonVariants } from "@/components/ui";
import { causeAdvice, causeName, type Cause } from "@/lib/findings/causes";
import type { MechanicsRow } from "@/lib/findings/mechanics-view";
import { situationHref } from "@/lib/findings/situations";
import type { Locale } from "@/lib/i18n/config";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { InReport, weaponName } from "./sections";
import { copyOf, triesOf, valueText } from "./copy";
import { LeadReset } from "./lead";

interface Shared {
  /** The player's nickname. */
  name: string;
  matchId: string;
  steamId: string;
  t: TFunction;
  locale: Locale;
}

/** The left side says it, the right side shows it; one moment is always there when the match has any. */
function Top({ label, clip, children }: { label: string; clip: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={label} className={cn("grid border-b border-[var(--border)]", clip && "lg:min-h-[360px] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.72fr)]")}>
      <div className="flex min-w-0 flex-col gap-3 px-3 py-4 sm:px-5 sm:py-5">{children}</div>
      {clip && <div className="flex min-w-0 flex-col border-[var(--border)] max-lg:border-t lg:border-l [&>*]:grow">{clip}</div>}
    </section>
  );
}

/** Opens the clip window of these situations; the screen's one lime button. */
function MomentsButton({ keys, costly, matchId, steamId, t, locale }: Omit<Shared, "name"> & { keys: string[]; costly: boolean }) {
  if (keys.length === 0) return null;
  return (
    <Link href={situationHref(matchId, steamId, keys[0])} className={cn(buttonVariants({ variant: "cta" }), "mt-auto h-11 self-start max-sm:w-full lg:h-10")}>
      <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
      {momentsText(keys.length, costly, { t, locale })}
    </Link>
  );
}

/** "17/43 pojedynków", or how many tries an average has. */
function Tries({ row, t }: { row: MechanicsRow; t: TFunction }) {
  const { me, metric } = row;
  if (metric.unit === "") return t("raport.mechanika.inMatch");
  if (me.part == null) return t("raport.mechanika.samples", { n: me.samples });
  return (
    <>
      <span className="font-mono">
        {me.part}/{me.samples}
      </span>{" "}
      {triesOf(metric.key, t)}
    </>
  );
}

/**
 * One number at the top: the one that stands out the most in this match (the
 * weakest, or the best when nothing is weak) or the one picked in the table,
 * with what to do about it and the moments behind it.
 */
export function Spotlight({
  row,
  weapons,
  clip,
  ...shared
}: Shared & {
  row: MechanicsRow;
  /** The guns the number comes from, the worse one first. */
  weapons: Array<{ weapon: string; part: number; tries: number }>;
  clip: React.ReactNode;
}) {
  const { name: player, t, locale } = shared;
  const { me, axis, standing, out, cause, moments } = row;
  const { unit } = row.metric;
  const { name, info } = copyOf(row.metric, t);
  const text = (v: number | null) => valueText(v, unit, locale);
  // The other end of the line: who to look at.
  const top = axis?.others.at(-1);
  // Advice for whoever is in the lower half; the upper half needs none.
  const advice = out === "worst" || (out == null && standing && standing.beats < 50) ? t(cause ? causeAdvice(cause) : "raport.mechanika.aimFirst") : out === "best" ? t("raport.mechanika.keepIt") : null;
  return (
    <Top label={name} clip={clip}>
      {/* On a phone the title gets a line of its own under the place, so a long one doesn't break. */}
      <div className="relative">
        <div className="min-w-0 sm:pr-[180px]">
          <p className={cn("label-overline", out === "worst" ? "text-[var(--warning)]" : out ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]")}>
            {t(`raport.mechanika.numbers.${out == null ? "inMatch" : out === "worst" ? "weakest" : "strongest"}`)}
          </p>
          <h2 className="mt-3.5 flex items-center gap-2 font-display text-2xl font-semibold leading-tight sm:mt-0.5">
            {name}
            <InfoPopover label={t("raport.wspolne.info")}>{info}</InfoPopover>
          </h2>
        </div>
        <div className="absolute right-0 top-0 flex items-center gap-3">
          {standing && <StandingTag standing={standing} out={out} t={t} className={cn("mr-0 py-1 text-base", out && "px-2.5")} />}
          <LeadReset />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <span className="whitespace-nowrap font-mono text-[56px] font-bold leading-none tracking-[-0.04em] tabular-nums">
          <Amount text={text(me.value)} />
        </span>
        <span className="pb-1 text-sm leading-5 text-[var(--text-secondary)]">
          <Tries row={row} t={t} />
          {weapons.length > 0 && (
            <span className="block whitespace-nowrap">
              {weapons.map((w, i) => (
                <span key={w.weapon}>
                  {i > 0 && " · "}
                  {weaponName(w.weapon)} <span className="font-mono text-[var(--text-primary)]">{w.part}/{w.tries}</span>
                </span>
              ))}
            </span>
          )}
        </span>
        {advice && <p className="pb-1 text-[15px] font-medium text-[var(--text-primary)] max-sm:w-full sm:ml-auto">{advice}</p>}
      </div>
      {axis && standing && (
        <div className="lg:my-auto">
          <NumberAxis
            axis={axis}
            large
            name={`${player} ${text(me.value)}`}
            best={top && top.pos > (axis.me ?? 0) ? `${t("raport.mechanika.topPlayer")} ${top.name} ${text(top.value)}` : undefined}
            label={`${name}: ${text(me.value)}, ${standingText(standing, t)}`}
            format={text}
          />
          <AxisLegend name={player} pro={!!axis.pro} t={t} className="mt-2" />
        </div>
      )}
      <MomentsButton keys={moments.situations} costly={moments.costly} {...shared} />
    </Top>
  );
}

/** Advice for whoever is in the lower half; the upper half needs none. */
const adviceOf = (row: MechanicsRow): MessageKey | null => (row.standing && row.standing.beats < 50 ? (row.cause ? causeAdvice(row.cause) : "raport.mechanika.aimFirst") : null);

/** One end of the match the player is at, without a judgement. */
function End({ row, title, advice, name: player, t, locale }: Pick<Shared, "name" | "t" | "locale"> & { row: MechanicsRow; title: string; advice: MessageKey | null }) {
  const { name, info } = copyOf(row.metric, t);
  const text = (v: number | null) => valueText(v, row.metric.unit, locale);
  return (
    <div className="min-w-0">
      <p className="flex items-center justify-between gap-3">
        <span className="label-overline text-[var(--text-secondary)]">{title}</span>
        <StandingTag standing={row.standing!} out={null} t={t} />
      </p>
      <h3 className="mt-1 flex items-center gap-2 text-[15px] font-semibold leading-snug">
        {name}
        <InfoPopover label={t("raport.wspolne.info")}>{info}</InfoPopover>
      </h3>
      <p className="mb-1 mt-1.5 flex items-end gap-x-3">
        <span className="whitespace-nowrap font-mono text-[40px] font-bold leading-none tracking-[-0.04em] tabular-nums">
          <Amount text={text(row.me.value)} />
        </span>
        <span className="text-sm leading-5 text-[var(--text-secondary)]">
          <Tries row={row} t={t} />
        </span>
      </p>
      <NumberAxis axis={row.axis!} large name={`${player} ${text(row.me.value)}`} label={`${name}: ${text(row.me.value)}, ${standingText(row.standing!, t)}`} format={text} />
      {advice && <p className="mt-2 text-sm text-[var(--text-secondary)]">{t(advice)}</p>}
    </div>
  );
}

/**
 * The opening of an even match, the most common one: where the player stands
 * highest and lowest, unmarked, next to a moment. A mechanical mistake that
 * cost something takes the headline.
 */
export function EvenSpotlight({
  highest,
  lowest,
  mistake,
  costly,
  clip,
  elsewhere,
  ...shared
}: Shared & {
  highest: MechanicsRow | null;
  lowest: MechanicsRow | null;
  /** The most frequent costly mistake of this screen's kind, with its situations. */
  mistake: { cause: Cause; keys: string[] } | null;
  /** Every costly situation with a mistake of this screen's kind. */
  costly: string[];
  clip: React.ReactNode;
  /** Costly situations of other kinds, linked here when nothing below does it. */
  elsewhere: number;
}) {
  const { name, t, locale } = shared;
  const ends = [highest && { row: highest, title: t("raport.mechanika.numbers.highest") }, lowest && { row: lowest, title: t("raport.mechanika.numbers.lowest") }].filter((x) => x != null);
  const title = mistake ? t(causeName(mistake.cause)) : t(ends.length > 0 ? "raport.mechanika.even" : "raport.mechanika.allSmall");
  return (
    <Top label={title} clip={clip}>
      {mistake ? (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <p className="label-overline text-[var(--mistake)]">{t("raport.mechanika.costlyMistake")}</p>
            <h2 className="mt-0.5 font-display text-2xl font-semibold leading-tight">
              {title}
              {mistake.keys.length > 1 && <span className="ml-2 font-mono text-[var(--mistake)]">×{mistake.keys.length}</span>}
            </h2>
          </div>
          <p className="text-[15px] font-medium max-sm:w-full">{t(causeAdvice(mistake.cause))}</p>
        </div>
      ) : (
        <h2 className={cn("font-display text-2xl font-semibold leading-tight", ends.length === 0 && clip && "max-w-[24ch]")}>{title}</h2>
      )}
      {ends.length > 0 && (
        <>
          <div className={cn("grid gap-x-10 gap-y-4", !mistake && costly.length === 0 && "lg:my-auto", mistake ? "border-t border-[var(--border)] pt-3" : "pt-1", ends.length > 1 && "sm:grid-cols-2")}>
            {ends.map((e) => (
              <End key={e.title} {...e} advice={!mistake && e.row === lowest ? adviceOf(e.row) : null} name={name} t={t} locale={locale} />
            ))}
          </div>
          <AxisLegend name={name} pro={ends.some((e) => e.row.axis?.pro)} t={t} />
        </>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 empty:hidden">
        <MomentsButton keys={mistake?.keys ?? costly} costly {...shared} />
        {mistake && costly.length > mistake.keys.length && (
          <span className="text-sm text-[var(--text-secondary)]">{t("raport.mechanika.ofCostly", { n: costly.length })}</span>
        )}
        {elsewhere > 0 && <InReport only n={elsewhere} matchId={shared.matchId} steamId={shared.steamId} t={t} locale={locale} />}
      </div>
    </Top>
  );
}
