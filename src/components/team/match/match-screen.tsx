"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ListVideo, Play } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/translate";
import { playlistHref } from "@/lib/replay/playlist";
import type { MatchViewData, SideNades, UsualSpot } from "@/lib/team/match-view";
import type { RoleCount } from "@/lib/team/squad";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { buttonVariants, InfoPopover } from "@/components/ui";
import {
  InsightList,
  InsightSummary,
  KeyBadge,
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
  usePanel,
  useRoundSelection,
} from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { NADE_VAR, type PlayMapCallout } from "../play-map";
import { RoundView } from "../round-view";
import { useRoleName } from "../squad/player-form";
import { MatchMenu, type BoardTeam, type MatchFiling } from "./match-menu";
import { PlayList, RestRounds } from "./round-lists";
import { TurnsView } from "./turns-view";

type Side = "CT" | "T";

interface SideSpot {
  role: RoleCount | null;
  spot: UsualSpot | null;
}

export interface PlayerSpot extends Record<Side, SideSpot> {
  steamId: string;
  name: string;
  /** First duels of the round, won and lost. */
  openings: [number, number];
  kd: [number, number];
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
  boardTeams: BoardTeam[];
  filing: MatchFiling | null;
}

const FINDINGS = "team-match.findings";
const ROUNDS = "team-match.rounds";
const PREVIEW = "team-match.preview";
const PLAYERS = "team-match.players";
const UTILITY = "team-match.utility";
const NONE: MatchViewData["why"] = [];
/** Grenades per side on a phone; the wide screen has room for all of them. */
const PHONE_NADES = 3;

/** One match of a team: why rounds were lost, what was played, and the selected round on the map. */
export function MatchScreen({ matchId, map, date, teams, side, score, view, players, nades, round: asked, callouts, boardTeams, filing }: MatchScreenProps) {
  const t = useT();
  const locale = useLocale();
  const [tab, setTab] = useState<"why" | "plays">(view.why.length ? "why" : "plays");
  const insights = tab === "why" ? view.why : NONE;
  const numbers = useMemo(() => view.rounds.map((r) => r.round), [view.rounds]);
  const selection = useRoundSelection(insights, asked ?? view.why[0]?.rounds[0] ?? numbers[0], PREVIEW);
  const preview = usePanel(PREVIEW);
  const { round, insight } = selection;
  // A reason is first seen as all of its moments at once, a picked round as itself.
  const [together, setTogether] = useState(asked === null);
  const pickRound = (nr: number, of?: number) => {
    setTogether(false);
    selection.pickRound(nr, of);
  };
  const select = selection.stepRound;
  const stepRound = useCallback(
    (nr: number) => {
      setTogether(false);
      select(nr);
    },
    [select]
  );
  const pickInsight = (nr: number | null) => {
    setTogether(nr !== null);
    selection.pickInsight(nr);
    if (nr === null) return;
    preview.show();
    // Stacked, the map with the reason's moments is below the list: bring it up. Side by side it is in view already.
    requestAnimationFrame(() => {
      const el = document.getElementById(`panel-${PREVIEW.replaceAll(".", "-")}`)?.parentElement;
      const box = el?.getBoundingClientRect();
      if (!el || !box || (box.top < window.innerHeight / 2 && box.bottom > 160)) return;
      el.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };
  const shown = view.rounds.find((r) => r.round === round);
  const nameOf = (s: Side) => teams.find((x) => x.side === s)?.name ?? "";
  const rival = nameOf(side === "CT" ? "T" : "CT");
  const badge = insights.find((i) => i.nr === insight) ?? insights.find((i) => i.rounds.includes(round));
  const rest = tab === "why" ? view.whyRest : view.playsRest;
  const turns = tab === "why" && together && badge ? view.rounds.filter((r) => r.turn && badge.rounds.includes(r.round)) : [];
  const all = turns.length > 1;
  // The first reason is on the map before anyone opens it, so its row and rounds are lit too.
  const openNr = insight ?? (all && badge ? badge.nr : null);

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

  const playersPanel = players.length > 0 && (
    // On a phone the picture of the round comes first: it is what the reasons above open.
    <Panel id={PLAYERS} title={t("teamMatch.players")} className="@max-[60rem]/studio:order-1 @max-[60rem]/studio:border-b">
      <div className="overflow-x-auto">
        <table className="data-table [&_:is(td,th)]:!px-2 [&_th]:!tracking-normal sm:[&_:is(td,th)]:!px-1.5 sm:[&_:is(td,th):first-child]:!pl-5 max-sm:[&_:is(td,th):first-child]:!pl-3">
          <thead>
            <tr>
              <th>{t("team.colPlayer")}</th>
              <th className="!text-left max-sm:hidden">T</th>
              <th className="!text-left max-sm:hidden">CT</th>
              <th>{t("teamMatch.openings")}</th>
              <th>K/D</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.steamId}>
                {/* On a phone both sides go under the name, so the numbers are always on the screen. */}
                <td className="max-sm:!max-w-none max-sm:!whitespace-normal max-sm:!border-r-0">
                  <span className="font-medium">{p.name}</span>
                  {(["T", "CT"] as const).map((s) => (
                    <span key={s} className="flex items-baseline gap-2 text-[13px] leading-5 sm:hidden">
                      <b className="w-5 shrink-0 font-mono text-xs font-semibold" style={{ color: SIDE_VAR[s] }}>
                        {s}
                      </b>
                      <Spot {...p[s]} />
                    </span>
                  ))}
                </td>
                {(["T", "CT"] as const).map((s) => (
                  <td key={s} className="!text-left max-sm:hidden">
                    <Spot {...p[s]} />
                  </td>
                ))}
                <td>{p.openings.join(":")}</td>
                <td>{p.kd.join("/")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
  const top = nades[0]?.top[0];
  const nadesPanel = top && (
    <Panel
      id={UTILITY}
      className="grow-0 @max-[60rem]/studio:order-2"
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
                        {g.times > 1 && <span className="font-mono">{g.times}× </span>}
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
  );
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
        // Stacked, the panels of both columns are one list, so `order` can put the preview right under the reasons.
        className="@max-[60rem]/studio:[&>div]:contents"
        left={{
          panels: [ROUNDS, FINDINGS, ...(playersPanel ? [PLAYERS] : [])],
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
                <RoundAxis rounds={view.axis} insights={insights} openNr={openNr} currentRound={all ? undefined : round} onRound={pickRound} />
              </Panel>
              <Panel
                id={FINDINGS}
                title={t("teamMatch.findings")}
                summary={<InsightSummary insights={view.why} />}
                stripSummary={<InsightSummary insights={view.why} stacked />}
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
                {tab === "why" && insights.length > 0 && (
                  // Two facts take two lines next to a long row of rounds.
                  <div className="sm:[&_li>p>span]:line-clamp-none">
                    <InsightList insights={insights} rounds={view.axis} openNr={openNr} currentRound={all ? 0 : round} onInsight={pickInsight} onRound={pickRound} />
                  </div>
                )}
                {tab === "plays" && <PlayList rows={view.plays} currentRound={all ? 0 : round} onRound={pickRound} />}
                {rest.length > 0 && <RestRounds title={t(tab === "why" ? "teamMatch.rest" : "teamMatch.once")} rounds={rest} currentRound={all ? 0 : round} onRound={pickRound} />}
                {rest.length + (tab === "why" ? view.why : view.plays).length === 0 && (
                  <p className="px-3 py-6 text-sm text-[var(--text-secondary)] sm:px-5">{t(tab === "why" ? "teamMatch.noLost" : "teamMatch.noPlays")}</p>
                )}
                {/* On a phone after the reasons: above them it would push the first one off the screen. */}
                <div className="border-t border-[var(--border)] p-3 empty:hidden sm:hidden">{playLost("w-full")}</div>
              </Panel>
              {playersPanel}
            </>
          ),
        }}
        right={{
          panels: [PREVIEW, ...(nadesPanel ? [UTILITY] : [])],
          content: (
            <>
            {all && badge ? (
              <Panel
                id={PREVIEW}
                title={t("studio.preview")}
                summary={<InsightSummary insights={[badge]} />}
                actions={
                  <>
                    <KeyBadge nr={badge.nr} tone={badge.tone} />
                    <span className="min-w-0 flex-1 truncate font-display text-base font-semibold max-sm:hidden">{badge.title}</span>
                    <Link
                      href={playlistHref(view.lost.filter((r) => badge.rounds.includes(r.round)), 0, true)}
                      className={cn(buttonVariants({ variant: "primary" }), "h-8 max-sm:ml-auto pointer-coarse:h-11")}
                    >
                      <ListVideo className="h-4 w-4" aria-hidden />
                      {t(`teamMatch.playThese.${pluralForm(locale, badge.rounds.length)}`, { n: badge.rounds.length })}
                    </Link>
                  </>
                }
              >
                <TurnsView map={map} title={badge.title} advice={badge.advice} rounds={turns} callouts={callouts} onRound={stepRound} />
              </Panel>
            ) : (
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
            )}
            {nadesPanel}
            </>
          ),
        }}
      />
    </Studio>
  );
}

/** What a player does on a side: the role as on the roster, and the most frequent spot, a rare one too. */
function Spot({ role: found, spot }: SideSpot) {
  const roleName = useRoleName();
  // "Support" is what is left when no job fits: the spot says more on its own.
  const role = found?.role === "support" && spot ? null : found;
  if (!role && !spot) return <span className="text-[var(--text-tertiary)]">–</span>;
  return (
    <span className="flex min-w-0 items-baseline gap-x-2 sm:flex-col sm:items-start">
      {role && (
        <span className={cn("whitespace-nowrap font-sans text-sm", role.role === "support" ? "text-[var(--text-tertiary)]" : "text-[var(--text-primary)]")}>
          {/* "Anchor · B 12/12": the spot already names the site. */}
          {roleName(role.site === spot?.place ? { ...role, site: null } : role)}
        </span>
      )}
      {spot && (
        <span className="whitespace-nowrap font-mono text-[13px] text-[var(--text-secondary)]">
          {spot.top}{" "}
          <span className="text-[var(--text-tertiary)]">
            {spot.n}/{spot.of}
          </span>
        </span>
      )}
    </span>
  );
}

const SEGMENT =
  "inline-flex items-center justify-center border px-3 text-sm font-semibold transition-colors first:rounded-l-md last:rounded-r-md [&:not(:first-child)]:-ml-px focus-visible:relative focus-visible:z-10 focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11";
const SEGMENT_ON = "relative z-[1] border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]";
const SEGMENT_OFF = "border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]";
