"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ListVideo } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import { playlistHref } from "@/lib/replay/playlist";
import type { MatchViewData } from "@/lib/team/match-view";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { buttonVariants } from "@/components/ui";
import {
  InsightList,
  InsightSummary,
  MatchScore,
  Panel,
  RoundAxis,
  RoundAxisLegend,
  RoundPreview,
  RoundSummary,
  Studio,
  StudioColumns,
  StudioHeader,
  useRoundSelection,
} from "@/components/studio";
import type { PlayMapCallout } from "../play-map";
import { RoundView } from "../round-view";
import { MatchMenu, type MatchFiling } from "./match-menu";

type Side = "CT" | "T";

export interface PlayerSpot {
  steamId: string;
  name: string;
  roles: string[];
  t: string;
  ct: string;
  kd: string;
}

/** Grenades thrown most often on one side. */
export interface SideUtility {
  side: Side;
  top: Array<{ name: string; place: string; count: number }>;
}

export interface MatchScreenProps {
  matchId: string;
  map: string;
  date: string;
  /** Both lineups, ours first; `side` is the side they finished on. */
  teams: Array<{ side: Side; name: string }>;
  /** The analysed lineup. */
  side: Side;
  score: [number, number];
  view: MatchViewData;
  players: PlayerSpot[];
  utility: SideUtility[];
  /** Round from the address, when the match has it. */
  round: number | null;
  callouts: PlayMapCallout[];
  boardTeams: Array<{ id: string; name: string }>;
  filing: MatchFiling | null;
}

const FINDINGS = "team-match.findings";
const ROUNDS = "team-match.rounds";
const PREVIEW = "team-match.preview";
const PLAYERS = "team-match.players";
const UTILITY = "team-match.utility";

/** One match of a team: why rounds were lost, what was played, and the selected round on the map. */
export function MatchScreen({ matchId, map, date, teams, side, score, view, players, utility, round: asked, callouts, boardTeams, filing }: MatchScreenProps) {
  const t = useT();
  const [tab, setTab] = useState<"why" | "plays">(view.why.length ? "why" : "plays");
  const insights = tab === "why" ? view.why : view.plays;
  const numbers = useMemo(() => view.rounds.map((r) => r.round), [view.rounds]);
  const { round, insight, pickRound, stepRound, pickInsight } = useRoundSelection(insights, asked ?? view.why[0]?.rounds[0] ?? numbers[0], PREVIEW);
  const shown = view.rounds.find((r) => r.round === round);
  const nameOf = (s: Side) => teams.find((x) => x.side === s)?.name ?? "";
  const rival = nameOf(side === "CT" ? "T" : "CT");
  const badge = insights.find((i) => i.nr === insight) ?? insights.find((i) => i.rounds.includes(round));

  // The address always names what is on the screen, so it can be sent to a teammate.
  useEffect(() => {
    window.history.replaceState(null, "", `/matches/${matchId}/team?side=${side}&round=${round}`);
  }, [matchId, side, round]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest("input, select, textarea, [role=menu]")) return;
      const next = numbers[numbers.indexOf(round) + (e.key === "ArrowLeft" ? -1 : 1)];
      if (next === undefined) return;
      e.preventDefault();
      stepRound(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [numbers, round, stepRound]);

  return (
    <Studio>
      <StudioHeader
        title={
          <span className="flex items-center gap-1">
            <Link
              href={`/matches/${matchId}`}
              aria-label={t("teamMatch.back")}
              className="-ml-2 grid h-11 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </Link>
            <span className="truncate">{mapDisplayName(map)}</span>
          </span>
        }
        center={<MatchScore us={nameOf(side)} them={rival} usScore={score[0]} themScore={score[1]} />}
        meta={<span className="font-mono tabular-nums">{date}</span>}
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2 sm:px-5">
        <nav aria-label={t("teamMatch.pickTeam")} className="flex min-w-0 max-sm:flex-1">
          {teams.map((team) => (
            <Link
              key={team.side}
              href={`/matches/${matchId}/team?side=${team.side}&round=${round}`}
              scroll={false}
              aria-current={team.side === side ? "true" : undefined}
              className={cn(SEGMENT, "h-9 min-w-0 max-sm:flex-1", team.side === side ? SEGMENT_ON : SEGMENT_OFF)}
            >
              <span className="truncate">{team.name}</span>
            </Link>
          ))}
        </nav>
        <div className="sm:order-3">
          <MatchMenu matchId={matchId} map={map} side={side} round={shown} teams={boardTeams} filing={filing} />
        </div>
        {view.lost.length > 0 && (
          <Link href={playlistHref(view.lost, 0, true)} className={cn(buttonVariants({ variant: "cta" }), "h-9 max-sm:w-full sm:ml-auto pointer-coarse:h-11")}>
            <ListVideo className="h-4 w-4" aria-hidden />
            {t("teamMatch.playLost")}
            <span className="font-mono tabular-nums">{view.lost.length}</span>
          </Link>
        )}
      </div>
      <StudioColumns
        left={{
          panels: [FINDINGS, ROUNDS],
          content: (
            <>
              <Panel
                id={FINDINGS}
                title={t("teamMatch.findings")}
                summary={<InsightSummary insights={insights.slice(0, 4)} />}
                stripSummary={<InsightSummary insights={insights.slice(0, 4)} stacked />}
                className="grow-0"
                actions={
                  <div role="group" aria-label={t("teamMatch.view")} className="ml-auto flex">
                    {(["why", "plays"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={tab === v}
                        onClick={() => {
                          pickInsight(null);
                          setTab(v);
                        }}
                        className={cn(SEGMENT, "h-8", tab === v ? SEGMENT_ON : SEGMENT_OFF)}
                      >
                        {t(v === "why" ? "teamMatch.whyTab" : "teamMatch.playsTab")}
                      </button>
                    ))}
                  </div>
                }
              >
                {insights.length ? (
                  <InsightList insights={insights} rounds={view.axis} openNr={insight} currentRound={round} onInsight={pickInsight} onRound={pickRound} />
                ) : (
                  <p className="px-3 py-6 text-sm text-[var(--text-secondary)] sm:px-5">{t(tab === "why" ? "teamMatch.noLost" : "teamMatch.noPlays")}</p>
                )}
              </Panel>
              <Panel
                id={ROUNDS}
                title={t("teamMatch.rounds")}
                summary={<RoundSummary rounds={view.axis} />}
                stripSummary={<RoundSummary rounds={view.axis} stacked />}
                actions={<RoundAxisLegend />}
              >
                <RoundAxis rounds={view.axis} insights={tab === "why" ? insights : []} openNr={insight} currentRound={round} onRound={pickRound} />
              </Panel>
            </>
          ),
        }}
        right={{
          panels: [PREVIEW, PLAYERS],
          content: (
            <>
              <RoundPreview
                id={PREVIEW}
                round={round}
                rounds={numbers}
                time={shown?.key.clock}
                us={shown && { name: nameOf(side), side: shown.side, alive: shown.key.us }}
                them={shown && { name: rival, side: shown.side === "CT" ? "T" : "CT", alive: shown.key.them }}
                insight={badge}
                replay={shown && { matchId, round, tick: shown.key.tick, player: shown.key.player }}
                onRound={stepRound}
              >
                {shown && <RoundView map={map} round={shown} callouts={callouts} />}
              </RoundPreview>
              {players.length > 0 && (
                <Panel id={PLAYERS} title={t("teamMatch.players")} className="grow-0">
                  <div className="table-scroll">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>{t("team.colPlayer")}</th>
                          <th>T</th>
                          <th>CT</th>
                          <th>K/D</th>
                        </tr>
                      </thead>
                      <tbody>
                        {players.map((p) => (
                          <tr key={p.steamId}>
                            <td>
                              <span className="font-medium">{p.name}</span>{" "}
                              <span className="text-xs text-[var(--text-tertiary)]">{p.roles.join(" · ")}</span>
                            </td>
                            <td>{p.t}</td>
                            <td>{p.ct}</td>
                            <td className="font-mono">{p.kd}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              )}
            </>
          ),
        }}
      />
      {utility.length > 0 && (
        <Panel
          id={UTILITY}
          title={t("teamMatch.utility")}
          className="grow-0 border-t"
          summary={
            <span className="text-xs text-[var(--text-secondary)]">
              {utility[0].side} {utility[0].top[0].name} {utility[0].top[0].place} <b className="font-mono">×{utility[0].top[0].count}</b>
            </span>
          }
        >
          <div className="grid gap-x-8 px-3 py-3 sm:grid-cols-2 sm:px-5">
            {utility.map((u) => (
              <ul key={u.side} aria-label={u.side}>
                {u.top.map((g) => (
                  <li key={`${g.name}|${g.place}`} className="flex min-h-8 items-center gap-2 text-sm">
                    <b className={cn("w-6 shrink-0 font-mono text-xs", u.side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]")}>{u.side}</b>
                    <span className="shrink-0 text-[var(--text-secondary)]">{g.name}</span>
                    <span className="min-w-0 flex-1 truncate">{g.place}</span>
                    <span className="font-mono tabular-nums">×{g.count}</span>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </Panel>
      )}
    </Studio>
  );
}

const SEGMENT =
  "inline-flex items-center justify-center border px-3 text-sm font-semibold transition-colors first:rounded-l-md last:rounded-r-md [&:not(:first-child)]:-ml-px focus-visible:relative focus-visible:z-10 focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11";
const SEGMENT_ON = "relative z-[1] border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]";
const SEGMENT_OFF = "border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]";
