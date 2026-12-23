"use client";

import { useEffect, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { LazyFindingClip } from "@/components/replay/finding-clip-lazy";
import type { RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import type { ProAdvice } from "@/lib/winprob/persist";
import { ACTION_HORIZON_S } from "@/lib/winprob/situations";
import { cn } from "@/lib/utils/cn";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

type State = { status: "loading" } | { status: "error" } | { status: "done"; advice: ProAdvice | null };

/**
 * "Co zrobiłby pro" for one finding (S14): in how many of the closest pro
 * rounds the pros did what, and clips of those moments. The card offers it
 * only when there is an answer (`FindingView.proReady`).
 */
export function ProAdvicePanel({
  matchId,
  findingId,
  mapName,
  mapConfig,
}: {
  matchId: string;
  findingId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
}) {
  const t = useT();
  const [state, setState] = useState<State>({ status: "loading" });
  const [clipOf, setClipOf] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/matches/${matchId}/findings/${findingId}/pro`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((body: { advice: ProAdvice | null }) => alive && setState({ status: "done", advice: body.advice }))
      .catch(() => alive && setState({ status: "error" }));
    return () => {
      alive = false;
    };
  }, [matchId, findingId]);

  if (state.status === "loading") {
    return (
      <p className="flex items-center gap-2 text-xs text-[var(--text-tertiary)]" role="status">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        {t("winprob.proLoading")}
      </p>
    );
  }
  if (state.status === "error") return <p className="text-xs text-[var(--mistake)]">{t("winprob.proError")}</p>;
  const a = state.advice;
  if (!a) return <p className="text-xs text-[var(--text-tertiary)]">{t("winprob.proNoMatch")}</p>;

  const s = a.situation;
  const clip = clipOf != null ? a.examples[clipOf] : null;
  const doneByPros = a.you ? a.answer.actions.some((x) => x.action === a.you!.action) : true;

  return (
    <div className="space-y-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-2.5">
      <p className="text-xs text-[var(--text-tertiary)]">
        <span className={cn("font-semibold", s.side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]")}>
          {s.side}
        </span>{" "}
        {t("winprob.situation", {
          us: s.aliveUs,
          them: s.aliveThem,
          bomb: s.planted ? t("winprob.bombPlanted") : t("winprob.bombNotPlanted"),
          clock: clock(s.timeLeft),
        })}
      </p>
      <ul className="space-y-1.5" aria-label={t("winprob.proButton")}>
        {a.answer.actions.map((x) => {
          const mine = a.you?.action === x.action;
          return (
            <li key={x.action} className="space-y-0.5">
              <div className="flex items-baseline gap-2 text-xs">
                <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
                  {t(`winprob.actionPlural.${x.action}` as MessageKey)}
                  {mine && <span className="font-semibold text-[var(--accent-2)]"> · {t("winprob.you")}</span>}
                </span>
                <span className="font-mono text-[var(--text-primary)]">
                  {t("winprob.outOf", { n: x.n, total: a.answer.rounds })}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-3)]">
                <div
                  className={cn("h-full rounded-full", mine ? "bg-[var(--accent-2)]" : "bg-[var(--accent)]")}
                  style={{ width: `${(x.n / a.answer.rounds) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {a.you && !doneByPros && (
        <p className="text-xs text-[var(--text-secondary)]">
          {t("winprob.youDid", { action: t(`winprob.action.${a.you.action}` as MessageKey) })}
        </p>
      )}
      <p className="text-xs text-[var(--text-tertiary)]">
        {t("winprob.proSource", { rounds: a.answer.rounds, matches: a.answer.matches })}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {a.examples.map((ex, i) => (
          <button
            key={`${ex.matchId}-${ex.tick}-${ex.steamId}`}
            type="button"
            onClick={() => setClipOf(clipOf === i ? null : i)}
            aria-expanded={clipOf === i}
            className={cn(buttonVariants({ variant: clipOf === i ? "primary" : "secondary", size: "sm" }), "max-w-full")}
            title={`${t(`winprob.action.${ex.action}` as MessageKey)} · ${ex.label}`}
          >
            <Play className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">{ex.name || `Pro ${i + 1}`}</span>
          </button>
        ))}
      </div>
      {clip && (
        <LazyFindingClip
          key={clipOf}
          matchId={clip.matchId}
          mapName={mapName}
          mapConfig={mapConfig}
          roundNumber={clip.roundNumber}
          tick={clip.tick}
          steamId={clip.steamId}
          targetSteamId={null}
          severity="low"
          clip={{ before: 1, after: ACTION_HORIZON_S }}
          marker={false}
          autoLoad
          label={t("winprob.example", { match: clip.label, round: clip.roundNumber })}
        />
      )}
    </div>
  );
}
