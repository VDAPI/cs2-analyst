"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ChevronDown, ExternalLink, Eye, FileText, Loader2, RefreshCw, Target, Undo2 } from "lucide-react";
import { FeedbackButtons } from "@/components/coach/feedback-buttons";
import { useCoachText } from "@/components/coach/use-coach-text";
import { MomentMap, ReplayLink, usePanel } from "@/components/studio";
import { Button, InfoPopover, buttonVariants, useToast } from "@/components/ui";
import type { CoachPlanFocusText, CoachPlanText, CoachStatus } from "@/lib/coach/text";
import { useT } from "@/lib/i18n/client";
import { formatProgressValue } from "@/lib/progress/format";
import { metricLabel } from "@/lib/progress/labels";
import type { WeekGoal } from "@/lib/training/routine";
import { cn } from "@/lib/utils/cn";
import type { MomentPicture } from "./advice-moment";
import { barScale, drillPanel, type AdviceMetric } from "./advice-numbers";
import { MomentName } from "./today-moment";
import { GoalNumbers } from "./today-numbers";

export interface AdviceMoment {
  /** The finding. */
  id: string;
  matchId: string;
  steamId: string;
  map: string;
  /** Day of the match, when the other moment is from another match on this map. */
  date: string | null;
  round: number;
  tick: number;
  time: string;
  picture: MomentPicture | null;
  /** The picture was looked for; the second moment's waits until the drill is opened. */
  loaded: boolean;
}

export interface AdviceDrill {
  name: string;
  minutes: number;
  /** Its nearest day: "dziś", "czw"; null when the week's last one is gone. */
  day: string | null;
  how: string;
  /** How to count it. */
  check: string;
  /** One short number: "0 pudeł". */
  goal: string;
  /** Played on a server the app can't open. */
  server: "private" | "community" | null;
  /** Done in the replay, at the moment on screen. */
  replay: boolean;
  /** Workshop search for its map, or the screen of the app where it's done. */
  href: string | null;
}

/** Texts come ready from the server, so the catalog and the drills stay out of the browser. */
export interface AdviceItem {
  type: string;
  /** Two or three words: the name of the advice once it's hidden. */
  label: string;
  title: string;
  advice: string;
  why: string;
  metric: AdviceMetric;
  /** The week's goal, the same numbers as in "Dziś". */
  goal: WeekGoal;
  total: number;
  matches: number;
  drill: AdviceDrill | null;
  /** The player's own metric with no goal saved yet. */
  canFollow: boolean;
  /** The first one is shown. */
  moments: AdviceMoment[];
}

/** Advice turned down before this page was opened: another one took its place, only the way back is left. */
export interface AsideItem {
  type: string;
  label: string;
  aside: true;
}

interface CoachState {
  status: CoachStatus;
  writing: boolean;
  aiEnabled: boolean;
  aiLimit: number;
  rewrite: () => void;
}

const PAD = "px-3 sm:px-5 @[60rem]/studio:px-4";

/** Three pieces of advice side by side, split by hairlines and row by row in line; a short list on a phone. */
export function AdviceBoard({
  planId,
  context,
  items,
  played,
  window,
  initial,
  ratings: saved,
  aiEnabled,
  aiLimit,
  own,
}: {
  planId: string;
  /** Where the thumbs are stored: "plan:<week>:<steamId>". */
  context: string;
  /** In the order they were picked this week. */
  items: Array<AdviceItem | AsideItem>;
  /** A match was played this week. */
  played: boolean;
  /** Matches behind "now"; null while the player has fewer than that. */
  window: number | null;
  initial: { text: CoachPlanText; status: CoachStatus };
  ratings: Record<string, boolean>;
  aiEnabled: boolean;
  aiLimit: number;
  own: boolean;
}) {
  const { text, status, writing, rewrite } = useCoachText("/api/coach/plan", { planId }, initial, aiEnabled, true);
  const coach: CoachState = { status, writing, aiEnabled, aiLimit, rewrite };
  const [ratings, setRatings] = useState<Record<string, boolean | null>>(saved);
  const hidden = (item: AdviceItem | AsideItem): item is AsideItem => "aside" in item || (own && ratings[item.type] === false);
  const shown = items.filter((item) => !hidden(item)).length;
  const full = items.filter((item) => !("aside" in item));
  return (
    // The hairlines are the gaps, so the open previews are exactly as wide and as tall.
    <ol
      style={{ "--cards": items.map((item) => (hidden(item) ? "48px" : "minmax(0,1fr)")).join(" ") } as React.CSSProperties}
      className={cn(
        "grid gap-px bg-[var(--border)]",
        items.length === 1 ? "@[60rem]/studio:max-w-xl" : shown > 0 && "@[60rem]/studio:grid-cols-[var(--cards)]"
      )}
    >
      {items.map((item) => {
        const rate = (helpful: boolean | null) => setRatings((r) => ({ ...r, [item.type]: helpful }));
        return hidden(item) ? (
          <HiddenCard key={item.type} item={item} context={context} strip={items.length > 1 && shown > 0} fresh={saved[item.type] !== false} onRated={rate} />
        ) : (
          <AdviceCard
            key={item.type}
            item={item}
            slot={full.indexOf(item) + 1}
            text={text.focus.find((f) => f.type === item.type && f.ai)}
            coach={coach}
            context={context}
            rating={ratings[item.type] ?? null}
            onRated={rate}
            played={played}
            window={window}
            own={own}
          />
        );
      })}
    </ol>
  );
}

/** Turned down advice: a bar with the way back; between open cards a 48 px strip, like a shut column. */
function HiddenCard({
  item,
  context,
  strip,
  fresh,
  onRated,
}: {
  item: AdviceItem | AsideItem;
  context: string;
  strip: boolean;
  /** Hidden just now, so the focus moves from the thumb to the way back. */
  fresh: boolean;
  onRated: (helpful: boolean | null) => void;
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [loading, startLoading] = useTransition();
  const aside = "aside" in item;

  async function undo() {
    setSaving(true);
    onRated(null);
    const res = await fetch("/api/coach/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: item.type, context, helpful: null }),
    }).catch(() => null);
    setSaving(false);
    if (res?.ok) {
      // Its card isn't here: the server puts it back in the plan.
      if (aside) startLoading(() => router.refresh());
      return;
    }
    onRated(false);
    toast({ title: t("common.error"), variant: "error" });
  }

  return (
    <li
      aria-label={item.label}
      className={cn("flex min-h-14 min-w-0 items-center gap-3 bg-[var(--surface-1)] px-3 text-sm sm:px-5", strip && "@[60rem]/studio:row-span-3 @[60rem]/studio:flex-col-reverse @[60rem]/studio:justify-end @[60rem]/studio:px-0 @[60rem]/studio:py-2")}
    >
      <p role={fresh ? "status" : undefined} className={cn("min-w-0 grow text-[13px] leading-5 text-[var(--text-secondary)]", strip && "@[60rem]/studio:grow-0 @[60rem]/studio:[writing-mode:vertical-rl]")}>
        <span className="block font-medium text-[var(--text-primary)]">{item.label}</span>
        {t("trening.porady.hidden")}
      </p>
      <Button autoFocus={fresh} variant="secondary" size="sm" onClick={undo} disabled={saving || loading} aria-label={`${t("trening.porady.undo")}: ${item.label}`} className={cn("shrink-0 pointer-coarse:min-h-11", strip && "@[60rem]/studio:h-auto @[60rem]/studio:w-9 @[60rem]/studio:flex-col @[60rem]/studio:px-0 @[60rem]/studio:py-2.5")}>
        {saving || loading ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden /> : <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden />}
        <span className={cn(strip && "@[60rem]/studio:[writing-mode:vertical-rl]")}>{t("trening.porady.undo")}</span>
      </Button>
    </li>
  );
}

function AdviceCard({
  item,
  slot,
  text,
  coach,
  context,
  rating,
  onRated,
  played,
  window,
  own,
}: {
  item: AdviceItem;
  slot: number;
  /** The AI's words, when it wrote any. */
  text: CoachPlanFocusText | undefined;
  coach: CoachState;
  context: string;
  rating: boolean | null;
  onRated: (helpful: boolean | null) => void;
  played: boolean;
  window: number | null;
  own: boolean;
}) {
  const t = useT();
  const router = useRouter();
  const [loading, startLoading] = useTransition();
  // Shut until opened, so the remembered list holds the opened ones.
  const { open: untouched, toggle } = usePanel(drillPanel(slot));
  const open = !untouched;
  const [shown, setShown] = useState<string | null>(null);
  const moment = item.moments.find((m) => m.id === shown) ?? item.moments[0];
  const picture = moment?.picture;
  const bars = item.metric.bars.length > 0;
  const { drill } = item;
  const bodyId = `advice-${slot}`;

  function toggleDrill() {
    toggle();
    // The other moment's picture is drawn only once somebody may want it.
    if (!open && item.moments.some((m) => !m.loaded)) startLoading(() => router.refresh());
  }

  return (
    <li className="flex min-w-0 flex-col bg-[var(--surface-1)] @[60rem]/studio:row-span-3 @[60rem]/studio:grid @[60rem]/studio:grid-rows-subgrid @[60rem]/studio:gap-y-0">
      <div className="grid grow grid-cols-[132px_minmax(0,1fr)] content-start gap-x-3 gap-y-2.5 px-3 py-3 sm:px-5 @[60rem]/studio:flex @[60rem]/studio:flex-col @[60rem]/studio:gap-0 @[60rem]/studio:p-0">
        {picture ? (
          <Picture moment={moment} picture={picture} title={item.title} />
        ) : (
          // Nothing to draw: the matches take the picture's place (on a phone they stay under the numbers).
          <div className="hidden aspect-video flex-col justify-end bg-[var(--canvas)] px-4 pb-6 pt-6 @[60rem]/studio:flex">
            {bars ? <Bars metric={item.metric} className="h-full" /> : <p className="m-auto pb-6 text-[13px] text-[var(--text-secondary)]">{t("trening.porady.noPicture")}</p>}
          </div>
        )}
        <MomentBar moment={moment} bars={item.metric.bars.length} wide={!picture} />
        <h2
          className={cn(
            "row-start-1 self-center text-balance font-display font-semibold leading-snug @[60rem]/studio:min-h-[4.1em] @[60rem]/studio:self-auto @[60rem]/studio:px-4 @[60rem]/studio:pt-3.5 @[60rem]/studio:text-lg",
            picture ? "col-start-2" : "col-span-2"
          )}
        >
          {text?.action ?? item.advice}
        </h2>
        <div className="col-span-2 flex min-w-0 flex-col gap-3 @[60rem]/studio:px-4 @[60rem]/studio:pb-3">
          <div>
            <div className="mb-1 flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
              <span className="min-w-0 truncate">{item.metric.key ? metricLabel(t, item.metric.key) : t("trening.porady.perMatch")}</span>
              <InfoPopover label={t("trening.porady.why", { title: item.title })}>
                <Details item={item} text={text} coach={coach} moment={moment} window={window} />
              </InfoPopover>
              {item.metric.pro && (
                <span className="ml-auto shrink-0 whitespace-nowrap font-mono">
                  pro {item.metric.pro.n === 0 && "≈ "}
                  {formatProgressValue(item.metric, item.metric.pro.value)}
                </span>
              )}
            </div>
            <GoalNumbers goal={item.goal} played={played} large />
          </div>
          {bars && (
            <div className={cn(!picture && "@[60rem]/studio:hidden")}>
              <Bars metric={item.metric} className="h-9 @[60rem]/studio:h-12" />
              {/* Shares the line with the last bar's number, once that stands clear of it. */}
              <p className={cn("text-xs leading-4 text-[var(--text-secondary)]", item.metric.bars.length < 3 ? "mt-6" : "mt-1")}>
                <LastMatches n={item.metric.bars.length} />
              </p>
            </div>
          )}
        </div>
      </div>

      <div className={cn("flex min-h-12 items-center gap-2 border-t border-[var(--border)]", PAD)}>
        {drill && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={toggleDrill}
            className="group -ml-1 flex min-h-12 min-w-0 grow items-center gap-2 rounded-md pl-1 text-left text-sm font-medium leading-tight focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
          >
            <ChevronDown
              aria-hidden
              className={cn("h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150 group-hover:text-[var(--text-primary)]", !open && "-rotate-90")}
            />
            <span className="min-w-0 py-1.5">
              {drill.name}
              <span className="block text-[13px] font-normal text-[var(--text-secondary)]">
                {drill.day && `${drill.day} · `}
                <span className="font-mono">{t("trening.porady.minutes", { n: drill.minutes })}</span>
              </span>
            </span>
          </button>
        )}
        {own && (
          <div className="ml-auto">
            <FeedbackButtons type={item.type} context={context} initial={rating} onRated={onRated} />
          </div>
        )}
      </div>
      <div id={bodyId} hidden={!open}>
        {open && drill && (
          <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] bg-[var(--surface-2)]">
            <Drill drill={drill} moment={moment} />
            {item.moments.map((m) =>
              m === moment ? null : <OtherMoment key={m.id} moment={m} waiting={loading || !m.loaded} onShow={() => setShown(m.id)} />
            )}
            {item.canFollow && <FollowGoal metric={item.metric} />}
          </div>
        )}
      </div>
    </li>
  );
}

function LastMatches({ n }: { n: number }) {
  const t = useT();
  const [label, ...rest] = t("trening.porady.lastMatches", { n }).split(/(?=\d)/);
  return (
    <>
      {label}
      <span className="font-mono">{rest.join("")}</span>
    </>
  );
}

const replayTarget = (m: AdviceMoment) => ({ matchId: m.matchId, round: m.round, tick: m.tick, player: m.steamId, finding: m.id });

/** The frozen moment: a full preview in three columns, a thumbnail without texts on a phone. */
function Picture({ moment, picture, title }: { moment: AdviceMoment; picture: MomentPicture; title: string }) {
  const t = useT();
  const { crop, look, tags } = picture;
  return (
    <div className="relative row-span-2 flex aspect-video min-w-0 self-center overflow-hidden rounded-md bg-[var(--canvas)] @[60rem]/studio:self-auto @[60rem]/studio:rounded-none">
      <MomentMap
        // The box is exactly the crop's 16:9: no limit from the window's height, so the layers stay on one another.
        className="[--chrome:-200rem] lg:[--chrome:-200rem]"
        radarImage={picture.radarImage}
        crop={crop}
        players={picture.players}
        marks={picture.marks}
        label={t("trening.porady.picture", { map: moment.map, n: moment.round, time: moment.time, title })}
      />
      {look && (
        <svg aria-hidden viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} className="pointer-events-none absolute inset-0 h-full w-full">
          {look.wedge && <path d={look.wedge} fill="var(--mistake)" fillOpacity={0.3} />}
          <path d={`M${look.from}L${look.to}`} stroke="var(--mistake)" strokeWidth={2.5} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      <div aria-hidden className="hidden @[60rem]/studio:block">
        {tags.map((tag) => (
          <span
            key={tag.kind}
            style={{ left: `${((tag.at[0] - crop.x) / crop.w) * 100}%`, top: `${((tag.at[1] - crop.y) / crop.h) * 100}%` }}
            className={cn(
              "absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-mono text-[13px] font-semibold leading-none",
              tag.kind === "name"
                ? "[text-shadow:0_0_3px_var(--canvas),0_0_3px_var(--canvas),0_0_6px_var(--canvas)]"
                : "rounded bg-[var(--canvas)] px-1.5 py-1 tabular-nums ring-1 ring-[var(--border-hover)]"
            )}
          >
            {tag.text}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Which moment it is and the way into the real replay: under the full preview, on a phone under the advice. */
function MomentBar({ moment: m, bars, wide }: { moment: AdviceMoment | undefined; bars: number; wide: boolean }) {
  const t = useT();
  return (
    <div
      className={cn(
        "row-start-2 flex min-w-0 items-center gap-2 text-[13px] text-[var(--text-secondary)] @[60rem]/studio:min-h-12 @[60rem]/studio:border-y @[60rem]/studio:border-[var(--border)] @[60rem]/studio:px-4",
        wide ? "col-span-2" : "col-start-2",
        !m && "hidden @[60rem]/studio:flex"
      )}
    >
      {/* Names what the big box above shows: the preview, or the chart in its place. */}
      {m?.picture ? (
        <span className="-mr-1 hidden shrink-0 @[60rem]/studio:inline">{t("studio.preview")} ·</span>
      ) : (
        bars > 0 && (
          <span className="hidden shrink-0 @[60rem]/studio:mr-auto @[60rem]/studio:inline">
            <LastMatches n={bars} />
          </span>
        )
      )}
      {m && (
        <>
          <MomentName map={m.map} date={m.date} round={m.round} time={m.time} />
          <ReplayLink size="icon" className={cn("ml-auto", !m.picture && bars > 0 && "@[60rem]/studio:ml-0")} target={replayTarget(m)} time={m.time} />
        </>
      )}
    </div>
  );
}

/** One bar per match, up is better; green = the match met the week's target. A dot = nothing to measure. The target and the last bar carry their numbers. */
function Bars({ metric: m, className }: { metric: AdviceMetric; className: string }) {
  const t = useT();
  const values = m.bars.flatMap((b) => (b.value == null ? [] : [b.value]));
  const height = barScale(m.direction, [...values, m.target]);
  const last = m.bars.findLastIndex((b) => b.value != null);
  const at = { bottom: `${height(m.target).toFixed(1)}%` };
  const target = (
    <>
      {t("trening.dzis.goal")} <span className="font-mono font-semibold">{formatProgressValue(m, m.target)}</span>
    </>
  );
  return (
    <div
      role="img"
      aria-label={t("trening.porady.bars", {
        metric: m.key ? metricLabel(t, m.key) : t("trening.porady.perMatch"),
        values: m.bars.map((b) => (b.value == null ? t("trening.porady.noSample") : formatProgressValue(m, b.value))).join(", "),
        target: formatProgressValue(m, m.target),
      })}
      className={cn("flex gap-1.5", className)}
    >
      <div className="relative flex min-w-0 flex-1 gap-1.5">
        {m.bars.map((b, i) => (
          <span key={i} className="relative flex max-w-16 flex-1 items-end justify-center">
            {b.value == null ? (
              <i className="mb-0.5 h-1.5 w-1.5 rounded-full bg-[var(--text-tertiary)]" />
            ) : (
              <i
                style={{ height: `${height(b.value).toFixed(1)}%` }}
                className={cn(
                  "min-h-0.5 w-full rounded-t-sm",
                  b.met == null ? "border border-b-0 border-[var(--text-tertiary)]" : b.met ? "bg-[var(--good)]" : "bg-[var(--text-tertiary)] opacity-60"
                )}
              />
            )}
            {i === last && <b className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap font-mono text-xs font-semibold leading-4">{formatProgressValue(m, b.value)}</b>}
          </span>
        ))}
        <span style={at} className="absolute inset-x-0 border-t-2 border-dashed border-[var(--text-primary)]" />
      </div>
      <span className="relative shrink-0 text-xs leading-4">
        {/* The hidden copy keeps the width. */}
        <span className="invisible whitespace-nowrap">{target}</span>
        <span style={at} className="absolute right-0 translate-y-1/2 whitespace-nowrap">{target}</span>
      </span>
    </div>
  );
}

/** Behind (i): why it costs rounds, what the numbers are, and who wrote it. */
function Details({
  item,
  text,
  coach,
  moment,
  window,
}: {
  item: AdviceItem;
  text: CoachPlanFocusText | undefined;
  coach: CoachState;
  moment: AdviceMoment | undefined;
  window: number | null;
}) {
  const t = useT();
  const { goal, pro, bars } = item.metric;
  const note = coach.status === "limit" ? t("trening.porady.limitHit") : coach.status === "failed" ? t("trening.porady.failed") : t("trening.porady.limit", { n: coach.aiLimit });
  return (
    <div className="space-y-2">
      <p>{text?.why || item.why}</p>
      <p className="text-[var(--text-secondary)]">
        {item.goal.start != null && window && `${t("trening.porady.howStart", { n: window })} `}
        {window ? t("trening.porady.howNow", { n: window }) : t("trening.porady.howAll")} {t("trening.porady.howTarget")}
        {bars.length > 0 && ` ${t("trening.porady.howBars")}`}
      </p>
      <p className="text-[var(--text-secondary)]">
        {[
          item.total > 0 && t("trening.porady.moments", { total: item.total, matches: item.matches }),
          goal != null && t("trening.porady.longTerm", { value: formatProgressValue(item.metric, goal) }),
          pro && (pro.n > 0 ? t("trening.porady.proFrom", { n: pro.n }) : t("trening.porady.proGuess")),
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
      {moment && (
        <p>
          <Link href={`/report/${moment.matchId}?player=${moment.steamId}`} className="inline-flex items-center gap-1.5 py-1 font-medium text-[var(--accent-hover)] hover:underline">
            <FileText className="h-3.5 w-3.5" aria-hidden />
            {t("trening.porady.reportOf", { map: moment.map })}
          </Link>
        </p>
      )}
      <p className="text-[var(--text-secondary)]">{text ? t("trening.porady.sourceAi") : t("trening.porady.sourceRules")}</p>
      {coach.aiEnabled && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Button variant="secondary" size="sm" onClick={coach.rewrite} disabled={coach.writing || coach.status === "limit"}>
            {coach.writing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden />}
            {coach.writing ? t("coach.writing") : t("coach.rewrite")}
          </Button>
          <span className="text-xs text-[var(--text-secondary)]">{note}</span>
        </div>
      )}
    </div>
  );
}

const ROW = cn("flex min-h-12 items-center gap-1 text-sm", PAD);

/** What counts as done; how to do it is behind (i). The name is in the bar above. */
function Drill({ drill, moment }: { drill: AdviceDrill; moment: AdviceMoment | undefined }) {
  const t = useT();
  const link = cn(buttonVariants({ variant: "secondary", size: "sm" }), "ml-auto shrink-0 pointer-coarse:min-h-11");
  return (
    <div className={ROW}>
      <span className="min-w-0 leading-tight">
        {t("trening.porady.drillGoal")} <span className="ml-1 font-mono text-[13px] font-semibold">{drill.goal}</span>
        {drill.server && (
          <span className="block text-xs text-[var(--text-secondary)]">{t(drill.server === "private" ? "trening.porady.privateServer" : "trening.porady.server")}</span>
        )}
      </span>
      <InfoPopover label={t("trening.porady.drillHow", { name: drill.name })}>
        <div className="space-y-2">
          <p>{drill.how}</p>
          <p className="text-[var(--text-secondary)]">{drill.check}</p>
        </div>
      </InfoPopover>
      {drill.replay && moment ? (
        <ReplayLink size="icon" className="ml-auto" target={replayTarget(moment)} time={moment.time} />
      ) : drill.href?.startsWith("http") ? (
        <a href={drill.href} target="_blank" rel="noopener noreferrer" className={link}>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          {t("trening.porady.workshop")}
        </a>
      ) : (
        drill.href && (
          <Link href={drill.href} className={link}>
            {t("trening.porady.open")}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )
      )}
    </div>
  );
}

/** Another example of the same mistake: a click puts it in the preview, when there is one. */
function OtherMoment({ moment: m, waiting, onShow }: { moment: AdviceMoment; waiting: boolean; onShow: () => void }) {
  const t = useT();
  const name = <MomentName map={m.map} date={m.date} round={m.round} time={m.time} />;
  return (
    <div className={ROW}>
      {m.picture || waiting ? (
        <button
          type="button"
          aria-label={t("trening.porady.moment", { map: m.map, n: m.round })}
          title={t("trening.porady.moment", { map: m.map, n: m.round })}
          onClick={onShow}
          disabled={waiting}
          className="-ml-1 flex min-h-9 min-w-0 items-center gap-2 rounded-md px-1 text-left text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11"
        >
          <Eye className={cn("h-4 w-4 shrink-0", waiting && "animate-pulse")} aria-hidden />
          {name}
        </button>
      ) : (
        name
      )}
      <ReplayLink size="icon" className="ml-auto" target={replayTarget(m)} time={m.time} />
    </div>
  );
}

/** Saves the metric's long-term goal, so the Progress tab tracks it after this week too. */
function FollowGoal({ metric: m }: { metric: AdviceMetric }) {
  const t = useT();
  const toast = useToast();
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [limit, setLimit] = useState<number | null>(null);
  const goal = m.goal ?? m.target;

  async function save() {
    setState("saving");
    const res = await fetch("/api/progress/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ metric: m.key, target: goal }),
    }).catch(() => null);
    setState(res?.ok ? "saved" : "idle");
    if (res?.status === 409) {
      const body = (await res.json().catch(() => null)) as { limit?: number } | null;
      setLimit(body?.limit ?? 0);
    } else if (!res?.ok) toast({ title: t("trening.porady.followFailed"), variant: "error" });
  }

  return (
    <div className={ROW}>
      {limit != null ? (
        <p role="status" className="text-[var(--text-secondary)]">
          {t("trening.porady.followLimit", { n: limit })}
        </p>
      ) : (
        <Button variant="ghost" size="sm" className="-ml-3 pointer-coarse:min-h-11" onClick={save} disabled={state !== "idle"}>
          {state === "saved" ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Target className="h-3.5 w-3.5" aria-hidden />}
          {state === "saved" ? t("trening.porady.followed") : t("trening.porady.follow", { value: formatProgressValue(m, goal) })}
        </Button>
      )}
    </div>
  );
}
