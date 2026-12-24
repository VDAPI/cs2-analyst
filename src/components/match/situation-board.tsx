"use client";

import { useCallback, useMemo, useState } from "react";
import { Play } from "lucide-react";
import { Panel, Studio, StudioColumns } from "@/components/studio";
import { Button } from "@/components/ui";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import type { Cause } from "@/lib/findings/causes";
import type { LineHalf, LineRound } from "@/lib/findings/round-line";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { DeathMap } from "./death-map";
import { DeathList } from "./death-list";
import { RoundLine, RoundLineLegend } from "./round-line";
import { SituationDialog } from "./situation-dialog";
import { InsightItem, RoundChips } from "./situation-list";
import { Nums } from "./situation-parts";
import { SituationStage } from "./situation-stage";
import type { DeathView, InsightView, SituationView } from "./situation-view";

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
/** With this few lines beside the clip there is room for the numbers of the moment. */
const ROOM_FOR_MOMENT = 2;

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
const PLACES = "raport.miejsca";

/**
 * The first tab of a report: the whole match as one line of rounds, what cost
 * the player beside one big clip that plays by itself, and under them every
 * death and the numbers. The line, the list and the clip share one pick.
 */
export function SituationBoard({
  halves,
  situations,
  insights,
  title,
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
  /** "kosztownych sytuacji" in the right form, for the count in front of it. */
  title: string;
  /** Every death of the player. */
  deathList: { items: DeathView[]; traded: number; mainKiller: { name: string; n: number } | null };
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
  const listOf = (key: string) => [costly, deathKeys].find((l) => l.includes(key)) ?? [key];
  const [watching, setWatching] = useState<Watching | null>(() =>
    initialKey && byKey.has(initialKey)
      ? { key: initialKey, cause: null, keys: listOf(initialKey) }
      : null
  );
  const [pointed, setPointed] = useState<string | null>(null);
  /** The line beside the clip and the situation on it. */
  const [pick, setPick] = useState(() => ({ id: insights[0]?.id ?? REST, key: insights[0]?.shown ?? "" }));
  /** Pointed at on the round line, and in the list. */
  const [round, setRound] = useState<LineRound | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  const watch = useCallback((key: string, cause: Cause | null, keys: string[]) => {
    setWatching({ key, cause, keys });
    writeUrl(key);
  }, []);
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
  const moment = insights.length <= ROOM_FOR_MOMENT && rest.length === 0 && shown?.death != null;
  const rows = insights.length + (rest.length > 0 ? 1 : 0) + (moment ? 1 : 0);

  const openRound = (r: LineRound) => {
    if (!r.clip) return;
    const id = keysOf(pick.id).includes(r.clip) ? pick.id : (insights.find((i) => i.keys.includes(r.clip as string))?.id ?? (rest.includes(r.clip) ? REST : null));
    if (id) choose(id, r.clip);
    watch(r.clip, null, r.costly ? costly : deathKeys);
  };
  const pointAt = (r: LineRound | null) => {
    setRound(r);
    setPointed(r?.death ?? null);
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
  const watchable = costly.length > 0 ? costly : deathKeys;
  // Right of the list on a wide screen, under the picked line elsewhere; the same element, so it never reloads.
  const stage = shown && (
    <div
      key="stage"
      style={{ "--rows": rows } as React.CSSProperties}
      className="min-w-0 border-b border-[var(--border)] @[60rem]/studio:col-start-2 @[60rem]/studio:[grid-row:1/span_var(--rows)] @[60rem]/studio:border-b-0"
    >
      <SituationStage situation={shown} cause={picked?.cause ?? null} source={source} held={watching != null} onOpen={() => watch(shown.key, picked?.cause ?? null, picked?.keys ?? rest)} />
    </div>
  );
  // One flat list: moving the clip under another line keeps it mounted.
  const column = insights.flatMap((insight, i) => [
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
  ]);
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
  // Without a costly mistake the numbers are the first thing to work on.
  const deathsPanel = (
    <Panel
      key={DEATHS}
      id={DEATHS}
      title={t("raport.gora.dead.title")}
      summary={deathList.items.length}
      actions={
        <span className="ml-auto flex min-w-0 items-baseline gap-3 text-[13px] text-[var(--text-secondary)]">
          {deathList.mainKiller && (
            <span className="min-w-0 truncate">
              <b className="font-mono font-semibold text-[var(--mistake)]">{deathList.mainKiller.n}×</b> {deathList.mainKiller.name}
            </span>
          )}
          {deathList.traded > 0 && (
            <span className="shrink-0">
              <Nums>{t("raport.gora.dead.tradedOf", { n: deathList.traded })}</Nums>
            </span>
          )}
          <span className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">{deathList.items.length}</span>
        </span>
      }
    >
      {deathList.items.length > 0 ? (
        <DeathList deaths={deathList.items} active={pointed} onActive={setPointed} onWatch={(key) => watch(key, null, deathKeys)} />
      ) : (
        <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("raport.gora.dead.none")}</p>
      )}
    </Panel>
  );
  const numbersPanel = (
    <Panel key={NUMBERS} id={NUMBERS} title={t("raport.gora.numbers.title")} summary={numbers.summary}>
      {numbers.content}
    </Panel>
  );

  return (
    <div className="space-y-3">
      <Studio inset>
        <div data-tour="summary" className="border-b border-[var(--border)]">
          <div className="flex min-h-14 items-center gap-x-2 px-3 sm:gap-x-4 sm:px-5">
            <h2 className="min-w-0 font-display text-base font-semibold leading-tight tracking-tight sm:text-[22px] sm:tracking-normal">
              {costly.length > 0 ? (
                <>
                  <span className="font-mono text-[1.15em] font-bold text-[var(--mistake)]">{costly.length}</span> {title}
                </>
              ) : (
                t("raport.gora.fix.noCostly")
              )}
            </h2>
            <RoundLineLegend costly={costly.length > 0} className="ml-auto hidden @[52rem]/studio:flex" />
            {watchable.length > 0 && (
              <Button variant="cta" className="ml-auto h-11 shrink-0 px-3.5 sm:h-10 @[52rem]/studio:ml-0" onClick={() => watch(watchable[0], null, watchable)}>
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
                <span>
                  {t(costly.length > 0 ? "raport.gora.watch" : "raport.gora.fix.watchDeaths")}
                  {costly.length > 1 && <span className="hidden sm:inline"> {t("raport.gora.watchAll", { n: costly.length })}</span>}
                </span>
              </Button>
            )}
          </div>
          <RoundLine
            halves={halves}
            marked={marked}
            markTone={costly.length > 0 && insights.find((i) => i.id === (hover ?? pick.id))?.tone !== "good" ? "mistake" : "accent"}
            current={shown?.round ?? null}
            onOpen={openRound}
            onPoint={pointAt}
            replayOf={source.readOnly ? null : (nr) => `/replay/${source.matchId}?round=${nr}&player=${source.steamId}`}
          />
          <RoundLineLegend costly={costly.length > 0} className="px-3 pb-3 sm:px-5 @[52rem]/studio:hidden" />
        </div>

        {shown && (
          <div
            data-tour="top"
            className="-mb-px grid grid-cols-[minmax(0,1fr)] @[60rem]/studio:min-h-[clamp(390px,calc(100dvh-354px),620px)] @[60rem]/studio:grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)]"
          >
            {column}
            {moment && (
              <dl className="hidden min-w-0 grid-cols-2 content-center gap-x-6 gap-y-3 border-b border-r border-[var(--border)] px-5 py-3 @[60rem]/studio:grid">
                <p className="col-span-2 text-sm font-semibold">
                  {t("raport.gora.dead.inRound")} <span className="font-mono">R{shown.round}</span>
                </p>
                {shown.numbers.map((x) => (
                  <div key={x.label}>
                    <dt className="text-[13px] text-[var(--text-secondary)]">{x.label}</dt>
                    <dd className="font-mono text-lg font-semibold tabular-nums">{x.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </Studio>

      <Studio inset>
        <StudioColumns
          left={{
            panels: [DEATHS, NUMBERS],
            content: (<>
              {costly.length > 0 ? [deathsPanel, numbersPanel] : [numbersPanel, deathsPanel]}
            </>),
          }}
          right={{
            panels: [PLACES],
            content: (
              <Panel id={PLACES} title={t("raport.gora.dead.places")} summary={source.mapName}>
                {source.mapConfig && (
                  <DeathMap
                    deaths={deathList.items}
                    mapConfig={source.mapConfig}
                    crop={crop}
                    active={pointed}
                    onActive={setPointed}
                    onWatch={(key) => watch(key, null, deathKeys)}
                  />
                )}
              </Panel>
            ),
          }}
        />
      </Studio>

      {dialog}
    </div>
  );
}
