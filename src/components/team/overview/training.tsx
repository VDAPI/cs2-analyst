import Link from "next/link";
import { Play } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { playlistHref } from "@/lib/replay/playlist";
import { enoughRounds, isStrength, newestMissed, testable, type Topic } from "@/lib/team/overview";
import { PERCENT_FROM } from "@/lib/team/prep";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { ShareBar, shareText } from "./share";

interface Props {
  t: TFunction;
  locale: Locale;
  train: Topic[];
  /** Behind the opponents, but over too few tries to be sure. */
  check: Topic | null;
  rest: Topic[];
}

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_48px_56px_52px] items-center gap-x-2 px-3 sm:grid-cols-[minmax(0,1fr)_56px_60px_64px] sm:px-5";

/** The biggest gaps to the teams we played (or the one worth a look), with rounds to watch, then every other number next to theirs. */
export function Training({ t, locale, train, check, rest }: Props) {
  return (
    <>
      {train.length > 0 || check ? (
        <ol className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
          {(check ? [check] : train).map((topic) => (
            <TrainingRow key={topic.key} t={t} locale={locale} topic={topic} unsure={topic === check} />
          ))}
        </ol>
      ) : (
        <p className="border-b border-[var(--border)] px-3 py-3 text-sm text-[var(--text-secondary)] sm:px-5">{t(enoughRounds(rest) ? "teamOverview.nothing" : "teamOverview.tooFew")}</p>
      )}
      <div aria-hidden className={cn(COLUMNS, "border-b border-[var(--border)] py-2 text-right text-xs text-[var(--text-tertiary)]")}>
        <span />
        <span>{t("teamOverview.us")}</span>
        <span className="col-start-4">{t("teamOverview.rivals")}</span>
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {rest.map((topic) => (
          <li key={topic.key} className={cn(COLUMNS, "min-h-10 text-sm")}>
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <span className={testable(topic) ? undefined : "text-[var(--text-secondary)]"}>{t(`teamOverview.topic.${topic.key}`)}</span>
              {!testable(topic) && <span className="whitespace-nowrap text-xs text-[var(--text-tertiary)]">{t("teamOverview.small")}</span>}
            </span>
            <span className={cn("text-right font-mono text-base tabular-nums", testable(topic) ? "font-semibold" : "text-[var(--text-tertiary)]", isStrength(topic) && "text-[var(--good)]")}>{shareText(topic.us)}</span>
            <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{topic.us.played >= PERCENT_FROM && `${topic.us.won}/${topic.us.played}`}</span>
            <span className={cn("text-right font-mono text-base tabular-nums", testable(topic) ? "text-[var(--text-secondary)]" : "text-[var(--text-tertiary)]")}>
              <span className="sr-only">{t("teamOverview.rivals")} </span>
              {shareText(topic.them)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** `unsure`: too few tries, so it says where to look, not what is wrong. */
function TrainingRow({ t, locale, topic, unsure }: { t: TFunction; locale: Locale; topic: Topic; unsure: boolean }) {
  const color = unsure ? "var(--warning)" : "var(--mistake)";
  const title = t(`teamOverview.topic.${topic.key}`);
  const watch = newestMissed(topic);
  const rounds = t(`teamOverview.watch.${pluralForm(locale, watch.length)}`, { n: watch.length });
  const worst = topic.maps.length > 1 && topic.maps[0].played >= PERCENT_FROM ? topic.maps[0] : null;
  return (
    <li className="grid min-h-[96px] grid-cols-[84px_minmax(0,1fr)_auto] content-center items-center gap-x-2.5 gap-y-1.5 px-3 py-3 sm:px-5 @[72rem]/studio:grid-cols-[100px_minmax(0,1fr)_auto]">
      <div className="row-span-2 self-center whitespace-nowrap">
        <b className="block font-mono text-[34px] font-semibold leading-none tracking-[-0.05em] tabular-nums" style={{ color }}>{shareText(topic.us)}</b>
        <span className="mt-1.5 block text-[13px] leading-none text-[var(--text-secondary)]">
          {t("teamOverview.rivals")} <span className="font-mono">{shareText(topic.them)}</span>
        </span>
      </div>
      <h3 className="min-w-0 font-display text-[17px] font-semibold leading-tight">
        {unsure && <span className="block font-sans text-xs font-normal text-[var(--text-secondary)]">{t("teamOverview.check")}</span>}
        {title}
      </h3>
      <Link
        href={playlistHref(watch, 0, true)}
        aria-label={t("teamOverview.watchLabel", { title, rounds })}
        className="inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-3 font-display text-sm font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
      >
        <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
        {rounds}
      </Link>
      <div className="col-span-2 min-w-0 space-y-2">
        <ShareBar value={topic.us} mark={topic.them} color={color} />
        <p className="flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] text-[var(--text-secondary)]">
          <Fact value={topic.us} />
          {unsure ? <><Fact label={t("teamOverview.rivals")} value={topic.them} /><span className="text-[var(--warning)]">{t("teamOverview.small")}</span></> : <Fact label={t("teamOverview.recent")} value={topic.recent} />}
          {worst && !unsure && <Fact label={`${t("teamOverview.weakest")} ${mapDisplayName(worst.map)}`} value={worst} />}
        </p>
      </div>
    </li>
  );
}

const Fact = ({ label, value }: { label?: string; value: { won: number; played: number } }) => (
  <span className="whitespace-nowrap">
    {label && `${label} `}
    <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
      {value.won}/{value.played}
    </span>
  </span>
);
