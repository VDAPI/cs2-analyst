"use client";

import { useCallback, useMemo, useState } from "react";
import { Play } from "lucide-react";
import { Panel, PanelGroup, Studio } from "@/components/studio";
import { Button } from "@/components/ui";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import type { Cause } from "@/lib/findings/causes";
import type { DeathPatterns } from "@/lib/findings/deaths";
import type { LineHalf, LineRound } from "@/lib/findings/round-line";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { DeathsPanel } from "./deaths-panel";
import { RoundLine, RoundLineLegend } from "./round-line";
import { SituationDialog } from "./situation-dialog";
import { InsightDetails, InsightItem, RoundChips } from "./situation-list";
import { SituationStage } from "./situation-stage";
import type { DeathView, InsightView, SituationView } from "./situation-view";
import { SituationWatch } from "./situation-watch";

/** Where a situation's 2D data comes from. */
export interface ClipSource {
  matchId: string;
  steamId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  /** Public link token. */
  share?: string | null;
  /** No replay link and no sharing on public views. */
  readOnly?: boolean;
}

/** Id of the costly situations none of the causes covers. */
const REST = "rest";
/** A round picked on the line that no list holds: only on the clip. */
const ROUND = "round";

interface Watching {
  keys: string[];
  key: string;
  cause: Cause | null;
}

/** Keeps `?s=` in the address while a clip is open, so the window can be linked and survives a reload. */
function writeUrl(key: string | null) {
  const url = new URL(window.location.href);
  if (key) url.searchParams.set("s", key);
  else url.searchParams.delete("s");
  window.history.replaceState(null, "", url);
}

const DEATHS = "raport.smierci";
const NUMBERS = "raport.liczby";

/**
 * The first tab of a report: the whole match as one line of rounds, what cost
 * the player beside one big clip that plays by itself, and under them every
 * death and the numbers. The line, the list and the clip share one pick: a
 * round or a chip changes the clip, the clip opens its window.
 */
export function SituationBoard({
  halves,
  situations,
  insights,
  best,
  title,
  cost,
  deathList,
  crop,
  numbers,
  source,
  initialKey = null,
}: {
  /** Every round of the match, by half. */
  halves: LineHalf[];
  /** Every situation, and a clip for each death without one; what cost nothing opens from a link or the death list. */
  situations: SituationView[];
  insights: InsightView[];
  /** Rounds with 3 kills or more, the best first: what to watch when nothing was costly. */
  best: string[];
  /** "kosztownych sytuacji" in the right form, for the count in front of it. */
  title: string;
  /** "w 5 przegranych rundach": what the situations led to. */
  cost: string | null;
  /** Every death of the player. */
  deathList: { items: DeathView[]; patterns: DeathPatterns };
  /** Drawn part of the radar. */
  crop: RadarCrop;
  /** The numbers panel, rendered on the server. */
  numbers: { content: React.ReactNode; summary: React.ReactNode };
  source: ClipSource;
  initialKey?: string | null;
}) {
  const t = useT();
  const byKey = useMemo(() => new Map(situations.map((s) => [s.key, s])), [situations]);
  const costly = useMemo(() => situations.filter((s) => s.costly).map((s) => s.key), [situations]);
  const deathKeys = useMemo(() => deathList.items.map((d) => d.key), [deathList]);
  /** The list a linked clip belongs to, for the arrows. */
  const listOf = (key: string) => [costly, deathKeys, best].find((l) => l.includes(key)) ?? [key];
  const [watching, setWatching] = useState<Watching | null>(() =>
    initialKey && byKey.has(initialKey)
      ? { key: initialKey, cause: null, keys: listOf(initialKey) }
      : null
  );
  /** The line beside the clip and the situation on it. */
  const [pick, setPick] = useState(() => ({ id: insights[0]?.id ?? REST, key: insights[0]?.shown ?? "" }));
  /** Pointed at on the round line, and in the list. */
  const [round, setRound] = useState<LineRound | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  const watch = useCallback((key: string, cause: Cause | null, keys: string[]) => {
    setWatching({ key, cause, keys });
    writeUrl(key);
  }, []);
  const watchAll = useCallback((keys: string[], cause: Cause | null) => watch(keys[0], cause, keys), [watch]);
  const close = useCallback(() => {
    setWatching(null);
    writeUrl(null);
  }, []);

  const covered = new Set(insights.flatMap((i) => i.keys));
  const rest = costly.filter((k) => !covered.has(k));
  const keysOf = (id: string) => insights.find((i) => i.id === id)?.keys ?? (id === REST ? rest : []);
  const choose = (id: string, key?: string) =>
    setPick((p) => ({ id, key: key ?? (keysOf(id).includes(p.key) ? p.key : (insights.find((i) => i.id === id)?.shown ?? rest[0])) }));
  const shown = byKey.get(pick.key);
  const picked = insights.find((i) => i.id === pick.id);
  const proItem = insights.findIndex((i) => i.number?.beside?.label === t("raport.gora.metric.pro"));
  const marked = new Set(keysOf(hover ?? pick.id).map((k) => (byKey.get(k) as SituationView).round));
  const rows = insights.length + (rest.length > 0 ? 1 : 0);

  const openRound = (r: LineRound) => {
    if (!r.clip) return;
    choose([pick.id, ...insights.map((i) => i.id), REST].find((id) => keysOf(id).includes(r.clip as string)) ?? ROUND, r.clip);
  };

  const dialog = watching && (
    <SituationDialog
      situation={byKey.get(watching.key) as SituationView}
      cause={watching.cause}
      list={watching.keys.map((k) => byKey.get(k) as SituationView)}
      source={source}
      onPick={(key) => watch(key, watching.cause, watching.keys)}
      onClose={close}
    />
  );
  const calm = costly.length === 0;
  const watchable = !calm ? costly : best.length > 0 ? best : deathKeys;
  /** After "Obejrzyj"; on a phone only read out. */
  const watchWhat = !calm
    ? costly.length > 1 && t("raport.gora.watchAll", { n: costly.length })
    : t(best.length > 1 ? "raport.gora.watchBest" : best.length === 1 ? "raport.gora.watchBestOne" : "raport.gora.watchDeaths", { n: best.length });
  // Right of the list on a wide screen, under the picked line elsewhere; the same element, so it never reloads.
  const stage = shown && (
    <div
      key="stage"
      style={{ "--rows": rows } as React.CSSProperties}
      className="min-w-0 border-b border-[var(--border)] @[60rem]/studio:col-start-2 @[60rem]/studio:[grid-row:1/span_var(--rows)] @[60rem]/studio:border-b-0"
    >
      <SituationStage situation={shown} cause={picked?.cause ?? null} source={source} held={watching != null} onOpen={() => watch(shown.key, picked?.cause ?? null, picked?.keys ?? (pick.id === REST ? rest : listOf(shown.key)))} />
      {picked && (picked.number || picked.keys.length > 1) && (
        <InsightDetails insight={picked} situations={byKey} shown={pick.key} proTour={false} onPick={(key) => choose(picked.id, key)} className="px-3 pb-3 pt-1 sm:px-5 @[60rem]/studio:hidden" />
      )}
    </div>
  );
  // One flat list: moving the clip under another line keeps it mounted.
  const column = [pick.id === ROUND && stage, ...insights.flatMap((insight, i) => [
    <InsightItem
      key={insight.id}
      insight={insight}
      situations={byKey}
      picked={pick.id === insight.id}
      shown={pick.key}
      pointed={round != null && [...round.situations, round.death ?? ""].some((k) => insight.keys.includes(k))}
      tour={i === 0}
      proTour={i === proItem}
      onPick={(key) => choose(insight.id, key)}
      onPoint={(on) => setHover(on ? insight.id : null)}
    />,
    pick.id === insight.id && stage,
  ])];
  if (rest.length > 0) {
    column.push(
      <div
        key={REST}
        className={cn(
          "flex min-w-0 items-center gap-3 border-b border-[var(--border)] px-3 py-2 sm:px-5 @[60rem]/studio:border-r",
          pick.id === REST && "bg-[var(--surface-2)] shadow-[inset_3px_0_0_var(--accent)]"
        )}
      >
        <span className="shrink-0 text-sm text-[var(--text-secondary)]">{t("raport.gora.rest")}</span>
        <RoundChips keys={rest} situations={byKey} shown={pick.id === REST ? pick.key : null} onPick={(key) => choose(REST, key)} />
      </div>,
      pick.id === REST && stage
    );
  }
  const numbersPanel = (
    <Panel id={NUMBERS} title={t("raport.gora.numbers.title")} summary={numbers.summary}>
      <SituationWatch.Provider value={watchAll}>{numbers.content}</SituationWatch.Provider>
    </Panel>
  );

  return (
    <div className="space-y-3">
      <Studio inset>
        <div data-tour="summary" className="border-b border-[var(--border)]">
          <div className="flex min-h-14 items-center gap-x-2 px-3 pb-1.5 pt-1 sm:min-h-14 sm:pb-0 sm:gap-x-4 sm:px-5 sm:pt-0">
            <h2 className="min-w-0 font-display text-base font-semibold leading-tight tracking-tight sm:text-[22px] sm:tracking-normal">
              {costly.length > 0 ? (
                <>
                  <span className="font-mono text-[1.15em] font-bold text-[var(--mistake)]">{costly.length}</span> {title}
                  {cost && <span className="block font-sans text-xs font-normal leading-4 tracking-normal text-[var(--text-secondary)] sm:text-[13px]">{cost}</span>}
                </>
              ) : (
                t("raport.gora.fix.noCostly")
              )}
            </h2>
            <RoundLineLegend costly={costly.length > 0} clip={halves.some((h) => h.rounds.some((r) => r.clip && !r.died && !r.costly))} replay={!source.readOnly && halves.some((h) => h.rounds.some((r) => !r.clip))} className="ml-auto hidden @[52rem]/studio:flex" />
            {watchable.length > 0 && (
              <Button variant="cta" className="ml-auto h-11 shrink-0 px-3.5 sm:h-10 @[52rem]/studio:ml-0" onClick={() => watch(watchable[0], null, watchable)}>
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
                <span>
                  {t("raport.gora.watch")}
                  {watchWhat && <span className="sr-only sm:not-sr-only"> {watchWhat}</span>}
                </span>
              </Button>
            )}
          </div>
          <RoundLine
            halves={halves}
            marked={marked}
            markTone={(insights.find((i) => i.id === (hover ?? pick.id))?.tone ?? "mistake") === "mistake" ? "mistake" : "accent"}
            current={shown?.round ?? null}
            onOpen={openRound}
            onPoint={setRound}
            replayOf={source.readOnly ? null : (nr) => `/replay/${source.matchId}?round=${nr}&player=${source.steamId}`}
          />
        </div>

        {shown && (
          <div
            data-tour="top"
            className="-mb-px grid grid-cols-[minmax(0,1fr)] @[60rem]/studio:min-h-[clamp(390px,calc(100dvh-354px),620px)] @[60rem]/studio:grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)]"
          >
            {column}
          </div>
        )}
      </Studio>

      <Studio inset>
        <PanelGroup panels={[DEATHS, NUMBERS]}>
          <DeathsPanel
            id={DEATHS}
            deaths={deathList.items}
            patterns={deathList.patterns}
            mapConfig={source.mapConfig}
            crop={crop}
            onWatch={(key, keys) => watch(key, null, keys)}
          />
          {numbersPanel}
        </PanelGroup>
      </Studio>

      {dialog}
    </div>
  );
}
