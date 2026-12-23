"use client";

import { useMemo } from "react";
import {
  InsightList,
  InsightSummary,
  MatchScore,
  MomentMap,
  Panel,
  RoundAxis,
  RoundAxisLegend,
  RoundPreview,
  RoundSummary,
  Studio,
  StudioColumns,
  useRoundSelection,
} from "@/components/studio";
import { useT } from "@/lib/i18n/client";
import { radarCrop } from "@/lib/studio/radar-crop";
import type { Insight, Side } from "@/lib/studio/rounds";
import {
  aliveOn,
  BOMB_ON_A,
  SAMPLE_CALLOUTS,
  SAMPLE_DATE,
  SAMPLE_INSIGHTS,
  SAMPLE_MAP,
  SAMPLE_MOMENTS,
  SAMPLE_ROUNDS,
  SAMPLE_SCORE,
  SAMPLE_START_ROUND,
} from "./sample-data";

const PREVIEW = "landing.preview";
const ROUND_NUMBERS = SAMPLE_ROUNDS.map((r) => r.nr);
const CROP = radarCrop(SAMPLE_MAP);

/**
 * The product itself on the homepage: the match screen's own building blocks
 * on a made-up match. No replay button, the visitor has no match to open yet.
 */
export function SampleMatch() {
  const t = useT();
  const insights = useMemo<Insight[]>(
    () =>
      SAMPLE_INSIGHTS.map((i) => ({
        ...i,
        title: t(i.title),
        advice: t(i.advice),
        compare: t("landing.sample.pro", { n: i.pro }),
        who: typeof i.who === "string" ? i.who : t(i.who.key),
      })),
    [t]
  );
  const { round, insight, pickInsight, pickRound, stepRound } = useRoundSelection(insights, SAMPLE_START_ROUND, PREVIEW);

  const us = t("landing.sample.us");
  const them = t("landing.sample.them");
  const moment = SAMPLE_MOMENTS[round];
  const shown = insights.find((i) => i.nr === insight) ?? insights.find((i) => i.rounds.includes(round));
  const side = SAMPLE_ROUNDS[round - 1].side;
  const other: Side = side === "CT" ? "T" : "CT";

  return (
    // The sticky page header is 64 px high: a round picked on a phone scrolls to its map.
    <Studio inset className="[&_section]:scroll-mt-16">
      {/* StudioHeader's line without its h1: the page's h1 is in the hero. */}
      <header className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b border-[var(--border)] px-3 py-2 sm:px-5 @[45rem]/studio:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <h2 id="sample-title" className="truncate font-display text-xl font-bold uppercase tracking-[0.04em] sm:text-[26px] sm:leading-tight">
          Mirage
        </h2>
        <div className="col-span-2 row-start-2 justify-self-center @[45rem]/studio:col-span-1 @[45rem]/studio:col-start-2 @[45rem]/studio:row-start-1">
          <MatchScore us={us} them={them} usScore={SAMPLE_SCORE.us} themScore={SAMPLE_SCORE.them} />
        </div>
        <p className="col-start-2 row-start-1 flex items-center gap-4 justify-self-end text-[13px] text-[var(--text-secondary)] sm:text-sm @[45rem]/studio:col-start-3">
          <span>{t("landing.sample.badge")}</span>
          <span className="font-mono max-sm:hidden">{SAMPLE_DATE}</span>
        </p>
      </header>
      <StudioColumns
        // Stacked, the picture goes first: on a phone it is what explains the product.
        className="@max-[60rem]/studio:[&>div:last-child]:order-first @max-[60rem]/studio:[&>div:last-child]:border-b @max-[60rem]/studio:[&>div:last-child]:border-[var(--border)] @max-[60rem]/studio:[&>div:first-child]:border-b-0"
        left={{
          panels: ["landing.insights", "landing.rounds"],
          content: (
            <>
              <Panel
                id="landing.insights"
                title={t("landing.sample.insights")}
                className="grow-0"
                summary={<InsightSummary insights={insights} />}
                stripSummary={<InsightSummary insights={insights} stacked />}
              >
                <InsightList
                  insights={insights}
                  rounds={SAMPLE_ROUNDS}
                  openNr={insight}
                  currentRound={round}
                  onInsight={pickInsight}
                  onRound={pickRound}
                />
              </Panel>
              <Panel
                id="landing.rounds"
                title={t("landing.sample.rounds")}
                actions={<RoundAxisLegend />}
                summary={<RoundSummary rounds={SAMPLE_ROUNDS} />}
                stripSummary={<RoundSummary rounds={SAMPLE_ROUNDS} stacked />}
              >
                <RoundAxis rounds={SAMPLE_ROUNDS} insights={insights} openNr={insight} currentRound={round} onRound={pickRound} />
              </Panel>
            </>
          ),
        }}
        right={{
          panels: [PREVIEW],
          content: (
            <RoundPreview
              id={PREVIEW}
              round={round}
              rounds={ROUND_NUMBERS}
              time={moment?.time}
              us={moment && { name: us, side, alive: aliveOn(moment, side) }}
              them={moment && { name: them, side: other, alive: aliveOn(moment, other) }}
              insight={shown}
              onRound={stepRound}
            >
              {/* The same map stays under rounds without a moment, so the frame keeps its height. */}
              <div className="relative flex min-w-0 grow flex-col">
                <MomentMap
                  radarImage={`/maps/${SAMPLE_MAP}_radar.webp`}
                  crop={CROP}
                  callouts={moment?.marks.includes(BOMB_ON_A) ? SAMPLE_CALLOUTS.filter((c) => c.text !== "A") : SAMPLE_CALLOUTS}
                  players={moment?.players ?? []}
                  marks={moment?.marks}
                  label={moment ? t(moment.label.key, moment.label.params) : t("landing.sample.noInsight", { nr: round })}
                  className={moment ? undefined : "[&>div]:opacity-25"}
                />
                {!moment && (
                  <p aria-hidden className="absolute inset-0 grid place-items-center p-6 text-center font-display text-base font-semibold text-[var(--text-primary)]">
                    {t("landing.sample.noInsight", { nr: round })}
                  </p>
                )}
              </div>
            </RoundPreview>
          ),
        }}
      />
    </Studio>
  );
}
