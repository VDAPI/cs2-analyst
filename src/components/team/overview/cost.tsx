import Link from "next/link";
import { Play } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { playlistHref } from "@/lib/replay/playlist";
import { enoughRounds, isStrength, newestMissed, testable, type SideLeak, type Topic } from "@/lib/team/overview";
import { PERCENT_FROM } from "@/lib/team/prep";
import type { Record2 } from "@/lib/team/stats";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { SIDE_VAR } from "@/components/studio/tones";
import { ShareBar, shareText } from "./share";

interface Copy {
  t: TFunction;
  locale: Locale;
}

interface Props extends Copy {
  /** Our weak side, when it is what costs us the most. */
  leak: SideLeak | null;
  /** Certain gaps to our opponents, the biggest first; the first one leads when no side does. */
  train: Topic[];
  /** Every other number. */
  rest: Topic[];
}

/** What costs us rounds: one certain thing in large with its rounds to watch, the next ones smaller, then every number next to our opponents'. */
export function Cost({ t, locale, leak, train, rest }: Props) {
  const rows = leak ? train : train.slice(1);
  const certain = rest.filter(testable);
  const few = rest.filter((x) => !testable(x));
  return (
    <>
      {leak ? (
        <LeakLead t={t} locale={locale} leak={leak} />
      ) : train.length > 0 ? (
        <TopicLead t={t} locale={locale} topic={train[0]} />
      ) : (
        <p className="border-b border-[var(--border)] px-3 py-3 text-sm text-[var(--text-secondary)] sm:px-5">{t(enoughRounds(rest) ? "teamOverview.nothing" : "teamOverview.tooFew")}</p>
      )}
      {rows.length > 0 && (
        <ol className="divide-y divide-[var(--border)] border-b border-[var(--border)]">
          {rows.map((topic) => (
            <TopicRow key={topic.key} t={t} locale={locale} topic={topic} />
          ))}
        </ol>
      )}
      {rest.length > 0 && (
        <>
          <div aria-hidden className={cn(COLUMNS, "border-b border-[var(--border)] py-1.5 text-right text-xs text-[var(--text-tertiary)]")}>
            <span />
            <span>{t("teamOverview.us")}</span>
            <span className="col-start-4">{t("teamOverview.rivals")}</span>
          </div>
          <Numbers t={t} topics={certain} />
          {few.length > 0 && (
            <>
              <h3 className="border-y border-[var(--border)] bg-[var(--surface-2)] px-3 py-1 text-xs text-[var(--text-secondary)] sm:px-5">{t("teamOverview.small")}</h3>
              <Numbers t={t} topics={few} dim />
            </>
          )}
        </>
      )}
    </>
  );
}

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_48px_56px_52px] items-center gap-x-2 px-3 sm:grid-cols-[minmax(0,1fr)_56px_60px_64px] sm:px-5";

function Numbers({ t, topics, dim }: { t: TFunction; topics: Topic[]; dim?: boolean }) {
  return (
    <ul className="divide-y divide-[var(--border)]">
      {topics.map((topic) => (
        <li key={topic.key} className={cn(COLUMNS, "min-h-9 text-sm", dim && "text-[var(--text-secondary)]")}>
          <span className="truncate">{t(`teamOverview.topic.${topic.key}`)}</span>
          <span className={cn("text-right font-mono text-base tabular-nums", !dim && "font-semibold", isStrength(topic) && "text-[var(--good)]")}>{shareText(topic.us)}</span>
          <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{topic.us.played >= PERCENT_FROM && `${topic.us.won}/${topic.us.played}`}</span>
          <span className="text-right font-mono text-base tabular-nums text-[var(--text-secondary)]">
            <span className="sr-only">{t("teamOverview.rivals")} </span>
            {shareText(topic.them)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The one big number of the screen. `color` marks the side; without it the number is a mistake. */
function LeadHead({ t, title, us, them, color, watch }: { t: TFunction; title: string; us: Record2; them: Record2; color?: string; watch: React.ReactNode }) {
  return (
    <div className="flex items-start gap-x-4">
      <b className="font-mono text-[56px] font-semibold leading-[0.9] tracking-[-0.07em] tabular-nums" style={{ color: color ?? "var(--mistake)" }}>
        {shareText(us)}
      </b>
      <div className="min-w-0 flex-1">
        <h3 className="font-display text-[22px] font-semibold leading-tight">{title}</h3>
        <p className="mt-0.5 whitespace-nowrap text-sm text-[var(--text-secondary)]">
          {t("teamOverview.rivals")} <Num>{shareText(them)}</Num>
        </p>
      </div>
      {watch}
    </div>
  );
}

const LEAD = "border-b border-[var(--border)] px-3 py-4 sm:px-5";
const FACTS = "mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[var(--text-secondary)]";

/** "Atak", or "Nuke: obrona" when it is one map. */
export const leakTitle = (t: TFunction, { side, map }: SideLeak) => (map ? t(`teamOverview.sideOn.${side}`, { map: mapDisplayName(map) }) : t(`teamOverview.side.${side}`));

function LeakLead({ t, locale, leak }: Copy & { leak: SideLeak }) {
  const color = SIDE_VAR[leak.side];
  const title = leakTitle(t, leak);
  const worst = weakestMap(leak.maps);
  return (
    <div className={LEAD}>
      <LeadHead t={t} title={title} us={leak.us} them={leak.them} color={color} watch={<Watch t={t} locale={locale} title={title} topic={leak} />} />
      <p className={FACTS}>
        <span className="whitespace-nowrap">
          <Num>{leak.lost.here}</Num> {t("teamOverview.ofLost", { n: leak.lost.all })}
        </span>
        <span className="whitespace-nowrap">
          {t(leak.map ? "teamOverview.otherMaps" : `teamOverview.onSide.${leak.side === "T" ? "CT" : "T"}`)} <Num>{shareText(leak.other)}</Num>
        </span>
        {worst && <Fact label={`${t("teamOverview.weakest")} ${mapDisplayName(worst.map)}`} value={worst} />}
      </p>
      <ol className="mt-3.5 grid gap-2">
        {leak.steps.map((s) => (
          <li key={s.key} className="grid grid-cols-[92px_minmax(0,1fr)_42px_44px] items-center gap-x-3 text-sm">
            <span className="truncate">{t(`teamOverview.step.${s.key}`)}</span>
            <ShareBar value={s.us} mark={s.them} color={color} className="h-2" />
            <span className="text-right font-mono text-base font-semibold tabular-nums">{shareText(s.us)}</span>
            <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{s.us.played >= PERCENT_FROM && `${s.us.won}/${s.us.played}`}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function TopicLead({ t, locale, topic }: Copy & { topic: Topic }) {
  const title = t(`teamOverview.topic.${topic.key}`);
  return (
    <div className={LEAD}>
      <LeadHead t={t} title={title} us={topic.us} them={topic.them} watch={<Watch t={t} locale={locale} title={title} topic={topic} />} />
      <ShareBar value={topic.us} mark={topic.them} color="var(--mistake)" className="mt-3.5 h-2" />
      <TopicFacts t={t} topic={topic} className={FACTS} />
    </div>
  );
}

function TopicRow({ t, locale, topic }: Copy & { topic: Topic }) {
  const title = t(`teamOverview.topic.${topic.key}`);
  return (
    <li className="grid min-h-[72px] grid-cols-[76px_minmax(0,1fr)_auto] content-center items-center gap-x-2.5 px-3 py-2.5 sm:px-5">
      <span className="whitespace-nowrap">
        <b className="block font-mono text-[26px] font-semibold leading-none tracking-[-0.05em] tabular-nums text-[var(--mistake)]">{shareText(topic.us)}</b>
        <span className="mt-1 block text-xs leading-none text-[var(--text-secondary)]">
          {t("teamOverview.rivals")} <span className="font-mono">{shareText(topic.them)}</span>
        </span>
      </span>
      <span className="min-w-0">
        <h3 className="font-display text-base font-semibold leading-tight">{title}</h3>
        <TopicFacts t={t} topic={topic} className="mt-1 flex flex-wrap gap-x-4 text-[13px] text-[var(--text-secondary)]" />
      </span>
      <Watch t={t} locale={locale} title={title} topic={topic} />
    </li>
  );
}

function TopicFacts({ t, topic, className }: { t: TFunction; topic: Topic; className: string }) {
  const worst = weakestMap(topic.maps);
  return (
    <p className={className}>
      <Fact label={t("teamOverview.all")} value={topic.us} />
      {/* Five matches or fewer: the same number again. */}
      {topic.recent.played < topic.us.played && <Fact label={t("teamOverview.recent")} value={topic.recent} />}
      {worst && <Fact label={`${t("teamOverview.weakest")} ${mapDisplayName(worst.map)}`} value={worst} />}
    </p>
  );
}

const weakestMap = (maps: Topic["maps"]) => (maps.length > 1 && maps[0].played >= PERCENT_FROM ? maps[0] : null);

const Num = ({ children }: { children: React.ReactNode }) => <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{children}</span>;

const Fact = ({ label, value }: { label: string; value: Record2 }) => (
  <span className="whitespace-nowrap">
    {label}{" "}
    <Num>
      {value.won}/{value.played}
    </Num>
  </span>
);

/** The rounds themselves, one after another in the 2D replay. */
function Watch({ t, locale, title, topic }: Copy & { title: string; topic: Pick<Topic, "missed"> }) {
  const moments = newestMissed(topic);
  if (moments.length === 0) return null;
  const rounds = t(`teamOverview.watch.${pluralForm(locale, moments.length)}`, { n: moments.length });
  return (
    <Link
      href={playlistHref(moments, 0, true)}
      aria-label={t("teamOverview.watchLabel", { title, rounds })}
      className="inline-flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-md bg-[var(--accent)] px-3 font-display text-sm font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
    >
      <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
      {rounds}
    </Link>
  );
}
