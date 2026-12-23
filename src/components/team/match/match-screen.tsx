"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ListVideo, Play } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import { playlistHref } from "@/lib/replay/playlist";
import type { MatchViewData, SideNades } from "@/lib/team/match-view";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { buttonVariants, InfoPopover } from "@/components/ui";
import {
  InsightList,
  InsightSummary,
  MatchScore,
  Panel,
  RoundAxis,
  RoundAxisLegend,
  RoundPreview,
  RoundSummary,
  replayHref,
  Studio,
  StudioColumns,
  StudioHeader,
  useRoundSelection,
} from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { NADE_VAR, type PlayMapCallout } from "../play-map";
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
  nades: SideNades[];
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
/** Grenades per side on a phone; the wide screen has room for all of them. */
const PHONE_NADES = 3;

/** One match of a team: why rounds were lost, what was played, and the selected round on the map. */
export function MatchScreen({ matchId, map, date, teams, side, score, view, players, nades, round: asked, callouts, boardTeams, filing }: MatchScreenProps) {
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

  const playersPanel = players.length > 0 ? (
    <Panel id={PLAYERS} title={t("teamMatch.players")}>
      <table className="data-table">
        <thead>
          <tr>
            <th>{t("team.colPlayer")}</th>
            <th className="max-sm:hidden">T</th>
            <th className="max-sm:hidden">CT</th>
            <th>K/D</th>
          </tr>
        </thead>
        <tbody>
          {players.map((p) => (
            <tr key={p.steamId}>
              {/* On a phone both spots go under the name, so K/D is always on the screen. */}
              <td className="max-sm:!max-w-none max-sm:!whitespace-normal max-sm:!border-r-0">
                <span className="font-medium">{p.name}</span>
                <span className="block text-xs text-[var(--text-tertiary)] max-sm:ml-2 max-sm:inline">{p.roles.join(" · ")}</span>
                <span className="flex flex-wrap gap-x-4 font-mono text-[13px] text-[var(--text-secondary)] sm:hidden">
                  {(["T", "CT"] as const).map((s) => (
                    <span key={s}>
                      <b className="font-semibold" style={{ color: SIDE_VAR[s] }}>
                        {s}
                      </b>{" "}
                      {s === "T" ? p.t : p.ct}
                    </span>
                  ))}
                </span>
              </td>
              <td className="max-sm:hidden">{p.t}</td>
              <td className="max-sm:hidden">{p.ct}</td>
              <td>{p.kd}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  ) : null;
  const top = nades[0]?.top[0];
  const nadesPanel = top ? (
    <Panel
      id={UTILITY}
      title={t("teamMatch.utility")}
      summary={
        <span className="truncate text-xs text-[var(--text-secondary)]">
          {nades[0].side} {top.name} {top.place}{" "}
          <b className="font-mono">
            {top.n}/{nades[0].of}
          </b>
        </span>
      }
    >
      <div className="grid sm:grid-cols-2 sm:divide-x sm:divide-[var(--border)]">
        {nades.map((u) => (
          <section key={u.side} aria-label={u.side} className="min-w-0 max-sm:[&:not(:first-child)]:border-t max-sm:[&:not(:first-child)]:border-[var(--border)]">
            <h3 className="flex items-baseline gap-2 px-3 pb-0.5 pt-2.5 font-mono text-sm font-semibold sm:px-5" style={{ color: SIDE_VAR[u.side] }}>
              {u.side}
              <span className="ml-auto pr-6 font-sans text-xs font-normal text-[var(--text-tertiary)]">{t("teamMatch.nadeRounds")}</span>
            </h3>
            <ul>
              {u.top.map((g, i) => (
                <li key={i} className={cn(i >= PHONE_NADES && "max-sm:hidden")}>
                  <Link
                    href={replayHref(g.first)}
                    aria-label={t("teamMatch.openNade", { name: `${g.name} ${g.place}`, nr: g.first.round })}
                    title={`R${g.first.round}`}
                    className="group/nade flex min-h-11 items-center py-1 leading-tight gap-2.5 px-3 text-sm hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5"
                  >
                    <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: NADE_VAR[g.type] }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        {g.name} <b className="font-semibold">{g.place}</b>
                      </span>
                      <span className="block truncate text-[13px] text-[var(--text-tertiary)]">
                        {g.by} <span className="font-mono tabular-nums">{g.clock}</span>
                      </span>
                    </span>
                    <span className="shrink-0 font-mono tabular-nums">
                      <b className="font-semibold">{g.n}</b>
                      <span className="text-[var(--text-secondary)]">/{u.of}</span>
                    </span>
                    <Play aria-hidden className="h-3.5 w-3.5 shrink-0 fill-current text-[var(--accent)] group-hover/nade:text-[var(--accent-hover)]" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Panel>
  ) : null;
  const playLost = (className: string) =>
    view.lost.length > 0 && (
      <Link href={playlistHref(view.lost, 0, true)} className={cn(buttonVariants({ variant: "cta" }), "h-9 pointer-coarse:h-11", className)}>
        <ListVideo className="h-4 w-4" aria-hidden />
        {t("teamMatch.playLost")}
        <span className="font-mono tabular-nums">{view.lost.length}</span>
      </Link>
    );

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
        {playLost("ml-auto max-sm:hidden")}
      </div>
      <StudioColumns
        left={{
          panels: [ROUNDS, FINDINGS],
          content: (
            <>
              {/* First, so both halves are on the screen whatever the number of findings. */}
              <Panel
                id={ROUNDS}
                title={t("teamMatch.rounds")}
                summary={<RoundSummary rounds={view.axis} />}
                stripSummary={<RoundSummary rounds={view.axis} stacked />}
                className="grow-0"
                actions={
                  <>
                    <RoundAxisLegend className="max-sm:hidden" />
                    <InfoPopover label={t("teamMatch.legend")} className="sm:hidden">
                      <RoundAxisLegend className="!w-auto flex-col !items-start gap-1 !pb-0" />
                    </InfoPopover>
                  </>
                }
              >
                <RoundAxis rounds={view.axis} insights={tab === "why" ? insights : []} openNr={insight} currentRound={round} onRound={pickRound} />
              </Panel>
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
                {/* On a phone after the reasons: above them it would push the first one off the screen. */}
                <div className="border-t border-[var(--border)] p-3 empty:hidden sm:hidden">{playLost("w-full")}</div>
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
          ),
        }}
      />
      {playersPanel && nadesPanel ? (
        <StudioColumns className="border-t border-[var(--border)]" left={{ panels: [PLAYERS], content: playersPanel }} right={{ panels: [UTILITY], content: nadesPanel }} />
      ) : (
        (playersPanel ?? nadesPanel) && <div className="border-t border-[var(--border)]">{playersPanel ?? nadesPanel}</div>
      )}
    </Studio>
  );
}

const SEGMENT =
  "inline-flex items-center justify-center border px-3 text-sm font-semibold transition-colors first:rounded-l-md last:rounded-r-md [&:not(:first-child)]:-ml-px focus-visible:relative focus-visible:z-10 focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11";
const SEGMENT_ON = "relative z-[1] border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]";
const SEGMENT_OFF = "border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]";
