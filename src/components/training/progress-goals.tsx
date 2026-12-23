"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Dumbbell, Pencil, Plus, Trash2 } from "lucide-react";
import { Panel, PanelGroup } from "@/components/studio";
import { Button, buttonVariants, Input, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { SuggestedGoal } from "@/lib/progress/goals";
import type { ChartSpan, FormSide, FormVerdict, GoalVerdict } from "@/lib/progress/compare";
import { formatProgressValue } from "@/lib/progress/format";
import { metricLabel } from "@/lib/progress/labels";
import { formatDate } from "@/lib/utils/formatters";
import { cn } from "@/lib/utils/cn";
import { CHANGE, ChangeIcon, WAITING_TONE, lineTone } from "./progress-change";
import { MatchChart, type ChartMatch, type ChartMetric } from "./progress-chart";

export interface GoalTrack {
  /** Metric or finding type; `key` is unique in its list, one goal per metric. */
  metric: ChartMetric;
  target: number;
  /** null = a goal of the week before the week's first match: not judged yet. */
  verdict: GoalVerdict | null;
  change: FormVerdict | null;
  before: FormSide;
  now: FormSide;
  /** The matches the two averages stand over. */
  span: ChartSpan;
  /** Positions on the track, %; null = not drawn. `near` = the two dots would overlap. */
  at: { before: number | null; now: number | null; target: number; near: boolean };
  /** The day of the week's plan that trains it; null = none this week. */
  practiseHref: string | null;
  /** Prefilled when the player sets their own goal: a harder one once it's reached. null = not a metric, can't be set. */
  next: number | null;
  /** Of the last matches (`counted`), how many met the target on their own. */
  hits: number;
  counted: number;
  /** Only for the player's own goals. */
  own: { goalId: string; achievedAt: string | null } | null;
}

export interface GoalOption {
  key: string;
  unit: string;
  decimals: number;
  direction: "lower" | "higher";
  /** Average of the last matches; null with too little data. */
  now?: number | null;
  /** Target offered for the metric. */
  goal: number | null;
}

/** A metric can stand in both lists, so the list is part of the id. */
const trackId = (g: GoalTrack) => `${g.own ? "own" : "week"}-${g.metric.key}`;

const op = (direction: "lower" | "higher") => (direction === "lower" ? "≤" : "≥");
const ROW =
  "grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-3 px-3 text-left sm:px-5 @[52rem]/studio:grid-cols-[230px_minmax(0,1fr)_150px_120px_16px] @[52rem]/studio:gap-x-5";

function useGoalApi(maxGoals: number) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function send(url: string, init: RequestInit, done: string): Promise<boolean> {
    setBusy(true);
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        const title = res.status === 409 ? t("trening.postep.limit", { n: maxGoals }) : res.status === 400 ? t("trening.postep.invalid") : t("common.error");
        toast({ title, variant: "error" });
        return false;
      }
      toast({ title: done, variant: "success" });
      router.refresh();
      return true;
    } catch {
      toast({ title: t("common.error"), variant: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    save: (metric: string, target: number) =>
      send(
        "/api/progress/goals",
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metric, target }) },
        t("trening.postep.saved")
      ),
    remove: (id: string) => send(`/api/progress/goals/${id}`, { method: "DELETE" }, t("trening.postep.removed")),
    invalid: () => toast({ title: t("trening.postep.invalid"), variant: "error" }),
  };
}

type GoalApi = ReturnType<typeof useGoalApi>;

/** This week's goals and the player's own, each as a track: before → now → goal. One is open at a time. */
export function ProgressGoals({
  week,
  own,
  matches,
  options,
  suggestions,
  maxGoals,
}: {
  week: GoalTrack[];
  /** null on a teammate's screen: goals belong to the account. */
  own: GoalTrack[] | null;
  matches: ChartMatch[];
  options: GoalOption[];
  suggestions: SuggestedGoal[];
  maxGoals: number;
}) {
  const t = useT();
  const api = useGoalApi(maxGoals);
  const [openId, setOpenId] = useState<string | null>(week.concat(own ?? []).map(trackId)[0] ?? null);
  const [adding, setAdding] = useState(false);
  const full = own != null && own.length >= maxGoals;

  const track = (g: GoalTrack) => (
    <TrackRow
      key={trackId(g)}
      track={g}
      matches={matches}
      open={openId === trackId(g)}
      onToggle={() => setOpenId(openId === trackId(g) ? null : trackId(g))}
      editable={own != null}
      api={api}
    />
  );
  const offers = suggestions.length > 0 && (
    <ul className="flex flex-wrap gap-2">
      {suggestions.map((s) => {
        const o = options.find((x) => x.key === s.metric);
        if (!o) return null;
        return (
          <li key={s.metric} className="min-w-0 max-w-full">
            <button
              type="button"
              disabled={api.busy}
              onClick={async () => {
                if (await api.save(s.metric, s.target)) setAdding(false);
              }}
              className="flex min-h-11 max-w-full items-center gap-2 rounded-md border border-[var(--border)] px-3 text-left text-sm text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none disabled:opacity-50 sm:min-h-9 pointer-coarse:min-h-11"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden />
              <span className="min-w-0 truncate">{metricLabel(t, s.metric)}</span>
              <span className="shrink-0 font-mono text-[var(--text-tertiary)]">
                {formatProgressValue(o, s.from)} →{" "}
                <span className="text-[var(--text-primary)]">
                  {op(o.direction)} {formatProgressValue(o, s.target)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <PanelGroup panels={own ? ["training.week", "training.own"] : ["training.week"]}>
      <Panel id="training.week" title={t("trening.postep.week")} summary={<Shut tracks={week} />} actions={<Legend before={week.some((g) => g.at.before != null)} />}>
        {week.length > 0 ? <ul className="divide-y divide-[var(--border)]">{week.map(track)}</ul> : <Empty>{t("trening.postep.noWeek")}</Empty>}
      </Panel>
      {own && (
        <Panel
          id="training.own"
          title={t("trening.postep.own")}
          summary={<Shut tracks={own} />}
          actions={
            !adding && (
              <button
                type="button"
                onClick={() => setAdding(true)}
                disabled={full}
                title={full ? t("trening.postep.limit", { n: maxGoals }) : undefined}
                className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-[var(--accent-hover)] hover:underline focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none disabled:opacity-40"
              >
                <Plus className="h-4 w-4" aria-hidden />
                {t("trening.postep.add")}
              </button>
            )
          }
        >
          {adding && (
            <div className="space-y-3 border-b border-[var(--border)] px-3 py-3 sm:px-5">
              <GoalForm
                options={options.filter((o) => !own.some((g) => g.metric.key === o.key))}
                first={suggestions[0]?.metric}
                api={api}
                onDone={() => setAdding(false)}
              />
              {offers}
            </div>
          )}
          {own.length > 0 && <ul className="divide-y divide-[var(--border)]">{own.map(track)}</ul>}
          {own.length === 0 && !adding && (offers ? <div className="px-3 py-3 sm:px-5">{offers}</div> : <Empty>{t("trening.postep.noOwn")}</Empty>)}
        </Panel>
      )}
    </PanelGroup>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-3 py-3 text-sm text-[var(--text-secondary)] sm:px-5">{children}</p>;

const wordOf = (t: ReturnType<typeof useT>, v: GoalVerdict) => t(`trening.postep.${v}`);

/** A shut section keeps its result: one icon per goal, or how many there are while none is judged. */
function Shut({ tracks }: { tracks: GoalTrack[] }) {
  const t = useT();
  if (tracks.every((g) => g.verdict == null)) return tracks.length;
  return tracks.map((g) => g.verdict && <ChangeIcon key={g.metric.key} change={g.verdict} label={`${g.metric.label}: ${wordOf(t, g.verdict)}`} />);
}

function Legend({ before }: { before: boolean }) {
  const t = useT();
  return (
    <span className="ml-auto flex items-center gap-3 text-xs text-[var(--text-tertiary)] sm:gap-4">
      {before && (
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full border-2 border-[var(--text-tertiary)]" />
          {t("trening.postep.before")}
        </span>
      )}
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-[var(--text-secondary)]" />
        {t("trening.postep.now")}
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden className="h-3 w-0.5 bg-[var(--accent-2)]" />
        {t("trening.postep.target")}
      </span>
    </span>
  );
}

function TrackRow({
  track: g,
  matches,
  open,
  onToggle,
  editable,
  api,
}: {
  track: GoalTrack;
  matches: ChartMatch[];
  open: boolean;
  onToggle: () => void;
  editable: boolean;
  api: GoalApi;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const { icon: Icon, tone } = g.verdict ? CHANGE[g.verdict] : { icon: null, tone: WAITING_TONE };
  const bodyId = `track-${trackId(g)}`;
  const value = (v: number | null) => formatProgressValue(g.metric, v);
  const raise = g.own != null && g.verdict === "met";
  // Nothing to compare with: say how far the goal is.
  const word =
    g.verdict === "alone"
      ? t("trening.postep.missing", { v: formatProgressValue({ ...g.metric, unit: g.metric.unit === "%" ? "pp" : g.metric.unit }, Math.abs(g.target - g.now.value!)) })
      : g.verdict && wordOf(t, g.verdict);

  const practise = (variant: "cta" | "secondary") =>
    g.practiseHref && (
      <Link href={g.practiseHref} className={buttonVariants({ variant })}>
        <Dumbbell className="h-4 w-4" aria-hidden />
        {t("trening.postep.practise")}
      </Link>
    );

  return (
    <li className="min-w-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className={cn(ROW, "py-2 hover:bg-[rgba(190,160,255,0.04)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none @[52rem]/studio:h-[52px] @[52rem]/studio:py-0")}
      >
        <span className="text-sm font-semibold leading-tight text-[var(--text-primary)]">{g.metric.label}</span>
        <span className="flex items-baseline justify-end gap-2.5 whitespace-nowrap font-mono tabular-nums @[52rem]/studio:col-start-3 @[52rem]/studio:row-start-1 @[52rem]/studio:justify-between">
          <b className={cn("text-lg font-semibold", !g.now.enough && "text-[var(--text-tertiary)]")}>{value(g.now.value)}</b>
          <span className="text-[13px] text-[var(--text-tertiary)]">
            {op(g.metric.direction)} {value(g.target)}
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn("h-4 w-4 text-[var(--text-tertiary)] transition-transform duration-150 @[52rem]/studio:col-start-5 @[52rem]/studio:row-start-1", !open && "-rotate-90")}
        />
        <span className="col-span-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 @[52rem]/studio:contents">
          <Track track={g} tone={tone} />
          <span
            // One width for every word, so the goal line stands in one place down the whole list.
            className="flex w-[122px] items-center justify-end gap-1.5 whitespace-nowrap text-[13px] font-semibold @[52rem]/studio:col-start-4 @[52rem]/studio:row-start-1 @[52rem]/studio:w-auto @[52rem]/studio:justify-start"
            style={{ color: tone }}
          >
            {Icon && g.verdict !== "alone" && <Icon className="h-4 w-4 shrink-0" aria-hidden />}
            {word}
          </span>
        </span>
      </button>
      <div id={bodyId} hidden={!open}>
        {open && (
          <div className="px-3 pb-3 pt-1 sm:px-5">
            <p className="mb-1 flex flex-wrap gap-x-4 font-mono text-xs tabular-nums text-[var(--text-secondary)] sm:hidden">
              {g.before.enough && (
                <span>
                  {t("trening.postep.before")} {value(g.before.value)}
                </span>
              )}
              <span style={{ color: tone }}>
                {t("trening.postep.now")} {value(g.now.value)}
              </span>
              <span className="text-[var(--accent-2)]">
                {t("trening.postep.target")} {value(g.target)}
              </span>
            </p>
            <MatchChart
              metric={g.metric}
              matches={matches}
              span={g.span}
              target={g.target}
              before={g.before.enough ? g.before.value : null}
              now={g.now.enough ? g.now.value : null}
              nowTone={tone}
            />
            <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
              {editing ? (
                <GoalForm
                  options={[{ ...g.metric, now: g.now.enough ? g.now.value : null, goal: g.next }]}
                  first={g.metric.key}
                  api={api}
                  onDone={() => setEditing(false)}
                  valueOnly
                />
              ) : (
                <>
                  {g.counted > 0 && (
                    <p className="w-full text-[13px] text-[var(--text-secondary)] sm:mr-auto sm:w-auto">
                      {t("trening.postep.hits", { hits: g.hits, n: g.counted })}
                      {g.own?.achievedAt && <> · {t("trening.postep.reachedOn", { date: formatDate(g.own.achievedAt) })}</>}
                    </p>
                  )}
                  {g.own && (
                    <Button variant="ghost" disabled={api.busy} onClick={() => api.remove(g.own!.goalId)}>
                      <Trash2 className="h-4 w-4" aria-hidden />
                      {t("trening.postep.remove")}
                    </Button>
                  )}
                  {/* A reached goal of the player's own asks for a harder one; everything else asks for practice. */}
                  {raise && practise("secondary")}
                  {editable && g.next != null && (
                    <Button variant={raise ? "cta" : g.own ? "ghost" : "secondary"} onClick={() => setEditing(true)}>
                      {g.own ? <Pencil className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                      {t(g.own ? "trening.postep.edit" : "trening.postep.setOwn")}
                    </Button>
                  )}
                  {!raise && practise("cta")}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

/** Before → now → goal on one line; the right side is always better. */
function Track({ track: g, tone }: { track: GoalTrack; tone: string }) {
  const { before, now, near } = g.at;
  return (
    <span aria-hidden className="relative block h-8 min-w-0 @[52rem]/studio:col-start-2 @[52rem]/studio:row-start-1 @[52rem]/studio:h-full">
      <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-[var(--surface-3)]" />
      <span className="absolute inset-y-0 right-0 border-l-2 border-[var(--accent-2)] bg-[var(--accent-2-muted)]" style={{ left: `${g.at.target}%` }} />
      {before != null && now != null && !near && (
        <span
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full"
          style={{ left: `${Math.min(before, now)}%`, width: `${Math.abs(now - before)}%`, background: lineTone(g.change) }}
        />
      )}
      {before != null && (
        <span
          className={cn(
            "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--text-tertiary)] bg-[var(--surface-1)]",
            // Too close to stand apart: a ring around "now".
            near ? "h-[26px] w-[26px]" : "h-3 w-3"
          )}
          style={{ left: `${near ? now : before}%` }}
        />
      )}
      {now != null && (
        <span
          className={cn("absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full", near ? "h-4 w-4" : "h-[18px] w-[18px] shadow-[0_0_0_3px_var(--surface-1)]")}
          style={{ left: `${now}%`, background: tone }}
        />
      )}
    </span>
  );
}

const offered = (o?: GoalOption) => o?.goal?.toFixed(o.decimals) ?? "";

function GoalForm({
  options,
  first,
  api,
  onDone,
  valueOnly,
}: {
  options: GoalOption[];
  first?: string;
  api: GoalApi;
  onDone: () => void;
  valueOnly?: boolean;
}) {
  const t = useT();
  const initial = options.find((o) => o.key === first) ?? options[0];
  const [key, setKey] = useState(initial?.key ?? "");
  const [text, setText] = useState(offered(initial));
  const option = options.find((o) => o.key === key);
  const field = "min-w-0 space-y-1 text-xs text-[var(--text-secondary)]";

  return (
    <form
      className={cn("grid w-full gap-3 sm:items-end", valueOnly ? "sm:grid-cols-[180px_auto] sm:justify-end" : "sm:grid-cols-[minmax(0,320px)_180px_auto] sm:justify-start")}
      onSubmit={async (e) => {
        e.preventDefault();
        const v = Number(text.replace(",", "."));
        if (!option || text.trim() === "" || !Number.isFinite(v)) return api.invalid();
        // What is saved is what the track shows.
        if (await api.save(option.key, Number(v.toFixed(option.decimals)))) onDone();
      }}
    >
      {!valueOnly && (
        <label className={field}>
          <span>{t("trening.postep.metric")}</span>
          <select
            autoFocus
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setText(offered(options.find((o) => o.key === e.target.value)));
            }}
            className="h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-4)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-glow)] focus:outline-none sm:h-10"
          >
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {metricLabel(t, o.key)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className={field}>
        <span>
          {t("trening.postep.value")}
          {option && ` (${[op(option.direction), option.unit].filter(Boolean).join(" ")})`}
          {option?.now != null && (
            <>
              {" · "}
              {t("trening.postep.now")} <span className="font-mono text-[var(--text-primary)]">{formatProgressValue(option, option.now)}</span>
            </>
          )}
        </span>
        <Input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} className="h-11 font-mono sm:h-10" autoFocus={valueOnly} />
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={api.busy} className="flex-1 sm:flex-none">
          {t("trening.postep.save")}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}
