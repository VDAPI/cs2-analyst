"use client";

import { useCallback, useMemo, useState } from "react";
import { ChevronRight, Play } from "lucide-react";
import { Panel, Studio, StudioColumns } from "@/components/studio";
import { Button } from "@/components/ui";
import type { RadarConfig } from "@/lib/canvas/radar";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import type { Cause } from "@/lib/findings/causes";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { DeathMap } from "./death-map";
import { DeathList } from "./death-list";
import { SituationCard, type InsightView } from "./situation-card";
import { SituationDialog } from "./situation-dialog";
import { DeathMark, Nums } from "./situation-parts";
import type { DeathView, SituationView } from "./situation-view";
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

/** Situations outside the three cards shown before "Pokaż resztę". */
const REST_SHOWN = 4;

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
 * The first tab of a report: costly situations as at most three conclusions,
 * every death of the match with its clip, and the numbers next to the match.
 * Most matches hold few certain mistakes, so the deaths and the numbers carry
 * the tab when there are none.
 */
export function SituationBoard({
  situations,
  insights,
  title,
  deaths,
  deathList,
  crop,
  numbers,
  source,
  initialKey = null,
}: {
  /** Every situation, and a clip for each death without one; what cost nothing opens from a link or the death list. */
  situations: SituationView[];
  insights: InsightView[];
  /** "kosztownych sytuacji" in the right form, for the count in front of it. */
  title: string;
  /** Deaths among the costly situations. */
  deaths: { n: number; label: string };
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
  const [openCard, setOpenCard] = useState(0);
  const [pointed, setPointed] = useState<string | null>(null);
  const [allRest, setAllRest] = useState(false);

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
  const rest = costly.filter((k) => !covered.has(k)).map((k) => byKey.get(k) as SituationView);
  const shownRest = allRest ? rest : rest.slice(0, REST_SHOWN);
  const proCard = insights.findIndex((i) => i.number?.beside?.label === t("raport.gora.metric.pro"));

  const dialog = watching && (
    <SituationDialog
      situation={byKey.get(watching.key) as SituationView}
      cause={watching.cause}
      index={watching.keys.indexOf(watching.key)}
      total={watching.keys.length}
      source={source}
      onStep={(by) => {
        const { keys, key, cause } = watching;
        watch(keys[(keys.indexOf(key) + by + keys.length) % keys.length], cause, keys);
      }}
      onClose={close}
    />
  );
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
    <Studio inset>
      <Panel id={NUMBERS} title={t("raport.gora.numbers.title")} summary={numbers.summary}>
        <SituationWatch.Provider value={watchAll}>{numbers.content}</SituationWatch.Provider>
      </Panel>
    </Studio>
  );

  return (
    <div className="space-y-3">
      <div data-tour="summary" className="flex min-h-11 items-center gap-x-3 gap-y-1">
        <h2 className="min-w-0 font-display text-lg font-semibold leading-tight sm:text-[22px]">
          {costly.length > 0 ? (
            <>
              <span className="font-mono font-bold">{costly.length}</span> {title}
            </>
          ) : (
            t("raport.gora.fix.noCostly")
          )}
        </h2>
        {deaths.n > 0 && (
          <span className="hidden items-center gap-2 text-sm text-[var(--text-secondary)] sm:flex">
            <DeathMark label={t("raport.gora.death")} />
            <span>
              <span className="font-mono">{deaths.n}</span> {deaths.label}
            </span>
          </span>
        )}
        {costly.length > 0 ? (
          <Button variant="cta" className="ml-auto h-11 shrink-0 px-3.5 sm:h-10" onClick={() => watch(costly[0], null, costly)}>
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
            <span>
              {t("raport.gora.watch")}
              {costly.length > 1 && <span className="hidden sm:inline"> {t("raport.gora.watchAll", { n: costly.length })}</span>}
            </span>
          </Button>
        ) : (
          deathKeys.length > 0 && (
            <Button variant="cta" className="ml-auto h-11 shrink-0 px-3.5 sm:h-10" onClick={() => watch(deathKeys[0], null, deathKeys)}>
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
              {t("raport.gora.fix.watchDeaths")}
            </Button>
          )
        )}
      </div>

      {insights.length > 0 && <div data-tour="top" className={cn("grid grid-cols-1 gap-2 lg:gap-4", insights.length === 2 && "lg:grid-cols-2", insights.length >= 3 && "lg:grid-cols-3")}>
        {insights.map((insight, i) => (
          <SituationCard
            key={insight.cause}
            insight={insight}
            situations={byKey}
            total={costly.length}
            source={source}
            open={openCard === i}
            wide={insights.length === 1}
            tour={i === 0}
            proTour={i === proCard}
            onToggle={() => setOpenCard((o) => (o === i ? -1 : i))}
            onWatch={(key) => watch(key, insight.cause, insight.keys)}
          />
        ))}
      </div>}

      {rest.length > 0 && (
        <section
          aria-label={t("raport.gora.rest")}
          className={cn("grid gap-px overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--border)]", rest.length > 1 && "lg:grid-cols-2")}
        >
          {shownRest.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => watch(s.key, null, costly)}
              className="group flex h-12 min-w-0 items-center gap-2.5 bg-[var(--surface-1)] px-3.5 text-left text-sm transition-colors duration-150 last:odd:lg:col-span-full hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
            >
              <span className="shrink-0 font-mono font-bold">
                R{s.round} {s.time}
              </span>
              <span className="shrink-0 font-semibold">{s.rows[0].name}</span>
              <span className="min-w-0 truncate text-[var(--text-secondary)]">
                <Nums>{s.rows[0].fact}</Nums>
              </span>
              {s.death && <DeathMark label={t("raport.gora.death")} className="ml-auto lg:ml-0" />}
              <ChevronRight
                className={cn("h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform duration-150 group-hover:translate-x-0.5 lg:ml-auto", s.death ? "hidden lg:block" : "ml-auto")}
                aria-hidden
              />
            </button>
          ))}
          {shownRest.length < rest.length && (
            <button
              type="button"
              onClick={() => setAllRest(true)}
              className="h-11 bg-[var(--surface-1)] text-sm text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none lg:col-span-full"
            >
              {t("raport.gora.restMore")} <span className="font-mono">{rest.length - shownRest.length}</span>
            </button>
          )}
        </section>
      )}

      {/* Without a costly mistake the numbers are the first thing to work on. */}
      {costly.length === 0 && numbersPanel}
      <Studio inset>
        <StudioColumns
          left={{ panels: [DEATHS], content: deathsPanel }}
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
      {costly.length > 0 && numbersPanel}

      {dialog}
    </div>
  );
}
