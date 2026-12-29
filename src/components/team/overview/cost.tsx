import { ChevronDown } from "lucide-react";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { enoughRounds, isStrength, testable, verdict, type SideLeak, type Topic } from "@/lib/team/overview";
import { leakStage } from "@/lib/team/overview-why";
import { PERCENT_FROM } from "@/lib/team/prep";
import type { Record2 } from "@/lib/team/stats";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { SIDE_VAR } from "@/components/studio/tones";
import { ShareBar, shareText } from "./share";
import { Watch } from "./watch";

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
  /** Why the weak side loses, with its rounds to watch; loads on its own. */
  why?: React.ReactNode;
}

/** What costs us rounds: one certain thing in large with its rounds to watch, the next ones smaller, then every number next to our opponents'. */
export function Cost({ t, locale, leak, train, rest, why }: Props) {
  const rows = leak ? train : train.slice(1);
  // Under "what costs us" only what surely does; what goes well, is alike or too rare to tell is one click away.
  const told = rest.filter((x) => verdict(x) === -1);
  const well = rest.filter((x) => verdict(x) === 1);
  const even = rest.filter((x) => testable(x) && verdict(x) === 0);
  const few = rest.filter((x) => !testable(x));
  const folded = [...well, ...even, ...few];
  return (
    <>
      {leak ? (
        <LeakLead t={t} leak={leak} why={why} />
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
      {told.length > 0 && (
        <>
          <NumbersHead t={t} />
          <Numbers t={t} topics={told} />
        </>
      )}
      {folded.length > 0 && (
        <details className={cn("group/rest border-[var(--border)]", told.length > 0 && "border-t")}>
          <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 px-3 py-2 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 [&::-webkit-details-marker]:hidden">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-hover)]">
              <ChevronDown aria-hidden className="h-3.5 w-3.5 -rotate-90 transition-transform group-open/rest:rotate-0" />
              {t("teamOverview.restNumbers")}
            </span>
            {folded.slice(0, 3).map((x) => (
              <span key={x.key} className="whitespace-nowrap group-open/rest:hidden">
                {t(`teamOverview.topic.${x.key}`)} <span className="font-mono tabular-nums">{shareText(x.us)}</span>
              </span>
            ))}
          </summary>
          <div className="border-t border-[var(--border)]">
            {told.length === 0 && <NumbersHead t={t} />}
            <Numbers t={t} topics={[...well, ...even]} />
            {few.length > 0 && <h3 className="border-y border-[var(--border)] bg-[var(--surface-2)] px-3 py-1 text-xs text-[var(--text-secondary)] sm:px-5">{t("teamOverview.small")}</h3>}
            <Numbers t={t} topics={few} dim />
          </div>
        </details>
      )}
    </>
  );
}

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_48px_56px_52px] items-center gap-x-2 px-3 sm:grid-cols-[minmax(0,1fr)_56px_60px_64px] sm:px-5";

const NumbersHead = ({ t }: { t: TFunction }) => (
  <div aria-hidden className={cn(COLUMNS, "border-b border-[var(--border)] py-1.5 text-right text-xs text-[var(--text-tertiary)]")}>
    <span />
    <span>{t("teamOverview.us")}</span>
    <span className="col-start-4">{t("teamOverview.rivals")}</span>
  </div>
);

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

const LEAD = "border-b border-[var(--border)] px-3 py-4 sm:px-5";

/** "Atak", or "Nuke: obrona" when it is one map. */
export const leakTitle = (t: TFunction, { side, map }: SideLeak) => (map ? t(`teamOverview.sideOn.${side}`, { map: mapDisplayName(map) }) : t(`teamOverview.side.${side}`));

/** Our weak side next to our good one, when its rounds are lost, and why. */
function LeakLead({ t, leak, why }: { t: TFunction; leak: SideLeak; why: React.ReactNode }) {
  const color = SIDE_VAR[leak.side];
  const good = leak.side === "T" ? "CT" : "T";
  const worst = weakestMap(leak.maps);
  const stage = leakStage(leak);
  const behind = leak.steps.filter((s) => s.worse);
  const parts = [
    { key: "won", n: leak.us.won, fill: color },
    ...(["after", "before"] as const).map((key) => ({ key, n: leak.lostAt[key], fill: key === stage ? "var(--text-secondary)" : "var(--border-hover)" })),
  ].filter((x) => x.n > 0);
  const label = (key: string) => (key === "won" ? t("teamOverview.stage.won") : t(`teamOverview.stage.${leak.side}.${key as "before" | "after"}`));
  return (
    <div className={LEAD}>
      <div className="grid grid-cols-2 gap-x-4">
        <BigShare title={leakTitle(t, leak)} value={leak.us} color={color} note={`${t("teamOverview.rivals")} ${shareText(leak.them)}`} />
        <BigShare
          title={leak.map ? t("teamOverview.otherMaps") : t(`teamOverview.side.${good}`)}
          value={leak.other}
          color={SIDE_VAR[leak.map ? leak.side : good]}
          // Our good side is their weak one: what they won on the other one says it already.
          note={worst ? `${t("teamOverview.weakest")} ${mapDisplayName(worst.map)} ${shareText(worst)}` : null}
        />
      </div>
      <div className="mt-4 flex h-6 gap-px overflow-hidden rounded" role="img" aria-label={parts.map((x) => `${label(x.key)} ${x.n}`).join(", ")}>
        {parts.map((x) => (
          <span key={x.key} style={{ flexGrow: x.n, background: x.fill }} className="min-w-0 basis-0" />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {parts.map((x) => (
          <li key={x.key} className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", x.key === stage ? "font-semibold" : "text-[var(--text-secondary)]")}>
            <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: x.fill }} />
            <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{x.n}</span>
            {label(x.key)}
          </li>
        ))}
      </ul>
      {behind.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {behind.map((s) => (
            <li key={s.key} className="grid grid-cols-[92px_minmax(0,1fr)_42px_auto] items-center gap-x-3 text-sm">
              <span className="truncate">{t(`teamOverview.step.${s.key}`)}</span>
              <ShareBar value={s.us} mark={s.them} color={color} className="h-2" />
              <span className="text-right font-mono text-base font-semibold tabular-nums">{shareText(s.us)}</span>
              <span className="whitespace-nowrap text-xs text-[var(--text-secondary)]">
                {t("teamOverview.rivals")} <span className="font-mono tabular-nums">{shareText(s.them)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {why}
    </div>
  );
}

function BigShare({ title, value, color, note }: { title: string; value: Record2; color: string; note: string | null }) {
  return (
    <div className="min-w-0">
      <h3 className="font-display text-base font-semibold leading-tight first-letter:uppercase">{title}</h3>
      <p className="mt-1 flex items-end gap-x-2.5">
        <b className="font-mono text-[48px] font-semibold leading-[0.9] tracking-[-0.07em] tabular-nums" style={{ color }}>
          {shareText(value)}
        </b>
        {value.played >= PERCENT_FROM && (
          <span className="font-mono text-sm tabular-nums text-[var(--text-secondary)]">
            {value.won}/{value.played}
          </span>
        )}
      </p>
      {note && <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{note}</p>}
    </div>
  );
}

function TopicLead({ t, locale, topic }: Copy & { topic: Topic }) {
  const title = t(`teamOverview.topic.${topic.key}`);
  return (
    <div className={LEAD}>
      <div className="flex items-start gap-x-4">
        <b className="font-mono text-[56px] font-semibold leading-[0.9] tracking-[-0.07em] tabular-nums text-[var(--mistake)]">{shareText(topic.us)}</b>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[22px] font-semibold leading-tight">{title}</h3>
          <p className="mt-0.5 whitespace-nowrap text-sm text-[var(--text-secondary)]">
            {t("teamOverview.rivals")} <Num>{shareText(topic.them)}</Num>
          </p>
        </div>
        <Watch t={t} locale={locale} title={title} moments={topic.missed} />
      </div>
      <ShareBar value={topic.us} mark={topic.them} color="var(--mistake)" className="mt-3.5 h-2" />
      <TopicFacts t={t} topic={topic} className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-[var(--text-secondary)]" />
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
      <Watch t={t} locale={locale} title={title} moments={topic.missed} />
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

