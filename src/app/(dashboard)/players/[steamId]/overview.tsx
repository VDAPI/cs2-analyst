import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Panel, PanelGroup, Studio, StudioColumns } from "@/components/studio";
import { prisma } from "@/lib/db/prisma";
import { MatchNumbers, metricText, numbersSummary } from "@/components/match/match-numbers";
import { causeAdvice, causeName, type Cause } from "@/lib/findings/causes";
import { loadOthersInMatch, loadOthersInMatches } from "@/lib/findings/match-numbers";
import { measuredNorm, numbersInMatch } from "@/lib/findings/numbers";
import { buildPlayerHistory, CAUSE_RATE, mapShares, rateRows, weakerSide, worstMatches, type RateRow } from "@/lib/findings/player-history";
import { sideNumbers, sideRows, skillLanes, usualRole, type SideNumbers } from "@/lib/findings/player-portrait";
import { playerMetrics } from "@/lib/findings/report";
import { loadPlaceNames } from "@/lib/findings/place-names";
import { buildSituations, situationHref, type Situation } from "@/lib/findings/situations";
import { fmtRoundTime, replayHref } from "@/lib/findings/view";
import type { Locale } from "@/lib/i18n/config";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { proNorm } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import { aggregateAim, aggregateMechanics, aggregateTactics, aggregateUtility } from "@/lib/progress/metrics";
import { makeWorldToCanvas } from "@/lib/canvas/radar";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import type { Side } from "@/lib/utils/sideSplit";
import { InfoPopover } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { CauseBoard, SingleHead, type BoardCause, type BoardMatch, type BoardSituation } from "./cause-board";
import { bestAndWorstMap, mapRows } from "./map-rows";
import { MatchFocusProvider } from "./match-focus";
import { makeNum, shortDay } from "./num";
import { loadRoles, loadWindow, refreshOneStale, type Entry } from "./load";
import { placesOf } from "./place-maps";
import { PlacesInMatch } from "./places-in-match";
import { PlacesPanel } from "./places-panel";
import { ratio, share } from "./profile-stats";
import { roleNames, SidesPanel } from "./sides-panel";

/** Places listed per map: with more kills, and with more deaths. */
const PLACES = 5;
/** Situations from which a cause is called what costs most: a single one is not a habit. */
const HABIT = 2;

/** The first tab: who the player is, what costs them match by match, where they win duels, their numbers. `entries` newest first. */
export async function Overview({
  entries,
  steamId,
  userId,
  t,
  locale,
}: {
  entries: Entry[];
  steamId: string;
  userId: string;
  t: TFunction;
  locale: Locale;
}) {
  const num = makeNum(locale);
  const recent = [...entries].reverse();
  const maps = [...new Set(recent.map((e) => e.map))];
  const [matches, placeOf, norms, roles] = await Promise.all([
    loadWindow(recent.map((e) => e.matchId), steamId),
    loadPlaceNames(userId, maps),
    getNormTable(prisma, { pools: ["pro"], map: maps.length === 1 ? maps[0] : undefined }),
    loadRoles(entries.map((e) => e.matchId), steamId, userId),
  ]);
  refreshOneStale(matches);
  // One match is compared as in its report: places among ten players, numbers that lead to their moments.
  const only = matches.length === 1 ? matches[0] : null;
  const others = await (only
    ? loadOthersInMatch(prisma, { matchId: only.matchId, steamId, players: only.players })
    : loadOthersInMatches(prisma, matches.map((m) => m.matchId), steamId));

  const history = buildPlayerHistory(matches, steamId);
  const window = {
    mech: aggregateMechanics(matches.flatMap((m) => m.mech ?? [])),
    aim: aggregateAim(matches.flatMap((m) => m.aim ?? [])),
    tactics: aggregateTactics(matches.flatMap((m) => m.tactics ?? [])),
    utility: aggregateUtility(matches.flatMap((m) => m.utility ?? [])),
  };
  const normOf = (key: string) => proNorm(norms, key, { map: maps.length === 1 ? maps[0] : undefined });
  const rates = rateRows(window, normOf);
  // The report's own list, over the summed counts of these matches, next to everyone else in them.
  const numbers = numbersInMatch(playerMetrics(window.mech, window.aim, window.tactics, window.utility), others, {
    proOf: (key) => measuredNorm(normOf(key)),
    crowd: !only,
    situations: only?.findings ? (buildSituations(only.findings, only.match, steamId).all as Situation[]) : [],
  });
  const wentWorst = only ? null : worstMatches(matches);
  const nameOfCause = (cause: Cause) => t(cause === "alone" ? "raport.gracz.alone" : causeName(cause));

  const rounds = matches.flatMap((m, i) => m.rounds.map((r) => ({ ...r, judged: history.costly[i] != null })));
  const costlySides = history.situations.map((x) => x.side);
  const sides = { CT: sideNumbers(rounds, costlySides, "CT"), T: sideNumbers(rounds, costlySides, "T") };
  // One side of a short match would only repeat its score.
  const bothSides = sides.CT.rounds > 0 && sides.T.rounds > 0;
  const role = { CT: usualRole(roles.CT), T: usualRole(roles.T) };
  const lanes = skillLanes(matches.map((m) => m.players), steamId);

  const rows = mapRows(entries);
  const marks = bestAndWorstMap(rows);
  const top = rows.find((r) => r.map === marks.best) ?? [...rows].sort((a, b) => b.rating - a.rating)[0];
  const sum = (f: (e: Entry) => number) => entries.reduce((n, e) => n + f(e), 0);
  const firsts = { won: sum((e) => e.firstKills), all: sum((e) => e.firstKills + e.firstDeaths) };
  const firstsWon = share(firsts.won, firsts.all);
  const worst = history.causes[0];
  const path = `/players/${steamId}`;
  const weaker = weakerSide(matches.map((m) => m.rounds));
  // Where that side goes worst: the map the panel of places opens on.
  const weakMap =
    weaker &&
    maps
      .map((map) => ({ map, ...sideNumbers(matches.flatMap((m) => (m.map === map ? m.rounds.map((r) => ({ ...r, judged: false })) : [])), [], weaker) }))
      .sort((a, b) => a.kills - a.deaths - (b.kills - b.deaths))[0];
  const kd = (s: SideNumbers) => num(ratio(s.kills, s.deaths) ?? 0, 2);
  const single = history.situations.length === 1 ? history.situations[0] : null;
  const lead: FactProps =
    worst && worst.total >= HABIT
      ? {
          label: t("raport.gracz.costsMost"),
          value: nameOfCause(worst.cause),
          detail: `×${worst.total}`,
          note: (["CT", "T"] as const).map((side) => `${side} ${worst.situations.filter((i) => history.situations[i].side === side).length}`).join(" · "),
          href: "#koszty",
          tone: "mistake",
        }
      : weaker
        ? {
            label: t("raport.gracz.weakerSide"),
            value: weaker,
            detail: `K/D ${kd(sides[weaker])}`,
            note: weakMap && maps.length > 1 ? `${mapDisplayName(weakMap.map)} ${kd(weakMap)}` : undefined,
            href: "#miejsca",
            tone: weaker,
          }
        : {
            label: t("raport.gracz.costlyFull"),
            value: history.costly.every((c) => c == null) ? "–" : String(history.situations.length),
            name: single && worst ? nameOfCause(worst.cause) : undefined,
            note: single ? `R${single.round}` : undefined,
            number: true,
            href: "#koszty",
          };
  const facts: FactProps[] = [
    ...(bothSides ? [] : [{ label: t("raport.gracz.role"), value: roleNames(role.CT ?? role.T, t) || "–" }]),
    // The header has the rating and the only map of a single match.
    // Two matches stand side by side below; a best map is news from the third one on.
    ...(rows.length > 1 && entries.length > 2
      ? [{ label: t(marks.best ? "raport.gracz.bestMap" : "raport.gracz.topMap"), value: mapDisplayName(top.map), detail: `${num(top.rating, 2)} · ${top.wins}:${top.losses}`, href: "#miejsca" }]
      : rows.length === 1 && entries.length > 1
        ? [{ label: t("raport.gracz.wonMatches"), value: `${top.wins}/${top.matches}`, number: true, href: `${path}?tab=mecze` }]
        : []),
    { label: t("raport.gracz.rates.opening"), value: firstsWon == null ? "–" : `${num(firstsWon)}%`, detail: `${firsts.won}/${firsts.all}`, number: true, href: `${path}?tab=mecze` },
    { label: t("raport.gracz.clutches"), value: `${sum((e) => e.clutchWins)}/${sum((e) => e.clutchAttempts)}`, number: true, href: `${path}?tab=clutche` },
    { label: t("raport.gracz.multi"), value: String(rounds.filter((r) => r.frags.length >= 3).length), number: true, href: `${path}?tab=clutche` },
  ];
  /** The match each number went worst in. */
  const worstOf = (metric: string) => {
    const found = wentWorst?.get(metric);
    if (!found) return null;
    const { matchId, map, date } = recent[found.match];
    return {
      href: `/${found.screen}/${matchId}?player=${steamId}`,
      label: `${t("raport.gracz.worstMatch")}: ${mapDisplayName(map)} ${shortDay(date)}, ${metricText(found.metric, { t, locale })}`,
    };
  };
  const lanesPanel = lanes.length > 0 && (
    <Panel
      key="miejsce"
      id="gracz.miejsce"
      title={t("raport.gracz.inMatch")}
      summary={`${t(`raport.gracz.skills.${lanes[0].skill}`)} ${num(lanes[0].average, 1)}`}
      actions={
        <span className="ml-auto">
          <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.inMatchInfo")}</InfoPopover>
        </span>
      }
    >
      <PlacesInMatch
        lanes={lanes}
        averages={lanes.map((l) => (entries.length === 1 ? onePlace(l.average) : num(l.average, 1)))}
        matches={recent.map((e) => ({ id: e.matchId, title: `${mapDisplayName(e.map)} ${shortDay(e.date)} ${e.own}:${e.enemy}` }))}
        steamId={steamId}
      />
    </Panel>
  );

  const boardMatches = recent.map((e, i): BoardMatch => ({
    id: e.matchId,
    costly: history.costly[i],
    map: e.map,
    name: mapDisplayName(e.map),
    ...mapCode(e.map),
    date: shortDay(e.date),
    score: `${e.own}:${e.enemy}`,
    kd: `${e.kills}/${e.deaths}`,
    result: e.result,
    rating: e.hltvRating,
    ratingText: num(e.hltvRating, 2),
    stale: matches[i].stale,
  }));
  const costsPanel = (
    <div key="koszty" id="koszty" className="scroll-mt-16 border-b border-[var(--border)]">
      <Panel id="gracz.koszty" title={t(entries.length > 1 ? "raport.gracz.grid" : "raport.gracz.gridOne")} summary={`${t("raport.gracz.costly")} ${history.situations.length}`} actions={boardMatches.length === 1 && <SingleHead match={boardMatches[0]} steamId={steamId} />}>
        <CauseBoard
          steamId={steamId}
          matches={boardMatches}
          situations={history.situations.map((s): BoardSituation => {
            const m = matches[s.match];
            return {
              m: s.match,
              key: s.key,
              round: s.round,
              side: s.side,
              lost: s.lost,
              death: s.death,
              clock: m.stale ? null : fmtRoundTime(s.time, s.plantTime),
              at: s.pos && onRadar(m.map, s.pos),
              place: s.pos && placeOf(m.map, s.pos),
              from: s.from,
              tick: s.tick,
              to: s.to,
              target: s.target,
              report: situationHref(m.matchId, steamId, s.key),
              replay: replayHref(m.matchId, { id: s.findingId, roundNumber: s.round, tick: s.tick, steamId }),
            };
          })}
          causes={history.causes.map((c): BoardCause => {
            const rate = rates.find((r) => r.key === CAUSE_RATE[c.cause]);
            return {
              key: c.cause,
              name: nameOfCause(c.cause),
              advice: t(causeAdvice(c.cause)),
              counts: c.counts,
              total: c.total,
              situations: c.situations,
              maps: mapShares(
                c.situations.map((i) => history.situations[i]),
                recent.map((e, i) => (history.costly[i] == null ? null : e.map))
              ).map((s) => ({ map: s.map, perMatch: num(s.perMatch, 1) })),
              rate: rate ? { label: rateLabel(t, rate), pct: `${num(rate.pct)}%`, sample: `${rate.hits}/${rate.of}`, pro: rate.pro != null ? `pro ${num(rate.pro)}%` : null } : null,
            };
          })}
          maps={Object.fromEntries(maps.map((m) => [m, radarConfigFor(m)]))}
          average={num(recent.reduce((s, e) => s + e.hltvRating, 0) / recent.length, 2)}
          costlyTotal={history.situations.length}
        />
      </Panel>
    </div>
  );
  const placesPanel = (
    <div key="miejsca" id="miejsca" className="scroll-mt-16 border-b border-[var(--border)]">
      <PlacesPanel
        steamId={steamId}
        dates={Object.fromEntries(entries.map((e) => [e.matchId, shortDay(e.date)]))}
          start={lead.href === "#miejsca" ? weakMap?.map : undefined}
          side={lead.href === "#miejsca" ? weaker : null}
        maps={rows.map((row) => placesOf({ row, marks, matches: [...matches].reverse().map((m) => ({ ...m, kills: m.match.kills })), steamId, placeOf, num, shown: PLACES }))}
      />
    </div>
  );
  // One mistake is no pattern: with the weaker side as the headline, where it loses comes first.
  const placesFirst = lead.href === "#miejsca" && history.situations.length < HABIT;

  return (
    <MatchFocusProvider>
      <Studio inset>
        <FactStrip lead={lead} facts={facts} />
        {bothSides && lanesPanel ? (
          <StudioColumns
            className="border-b border-[var(--border)]"
            left={{ panels: ["gracz.strony"], content: <SidesPanel rows={sideRows(sides.CT, sides.T)} numbers={sides} roles={role} t={t} num={num} /> }}
            right={{ panels: ["gracz.miejsce"], content: lanesPanel }}
          />
        ) : (
          lanesPanel
        )}
        <PanelGroup panels={placesFirst ? ["gracz.mapy", "gracz.koszty", "gracz.pro"] : ["gracz.koszty", "gracz.mapy", "gracz.pro"]}>
          {placesFirst && placesPanel}
          {costsPanel}
          {!placesFirst && placesPanel}
          <Panel id="gracz.pro" title={t("raport.gora.numbers.title")} summary={numbersSummary(numbers, { t, locale })}>
            <MatchNumbers numbers={numbers} name={recent.at(-1)?.name ?? ""} i18n={{ t, locale }} crowd={!only} worstOf={worstOf} source={only && { matchId: only.matchId, steamId }} />
          </Panel>
        </PanelGroup>
      </Studio>
    </MatchFocusProvider>
  );
}

/** One match: "3.", or "8–9." when two players share the places. */
const onePlace = (place: number) => `${[...new Set([Math.floor(place), Math.ceil(place)])].join("–")}.`;

const FOCUS = "focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none";

interface FactProps {
  label: string;
  value: string;
  detail?: string;
  /** In words, behind a value that is a bare count. */
  name?: string;
  /** Small print behind the detail. */
  note?: string;
  href?: string;
  /** Set in the numbers' font. */
  number?: boolean;
  tone?: "mistake" | Side;
}

const TONE = { mistake: "text-[var(--mistake)]", CT: "text-[var(--ct-blue)]", T: "text-[var(--t-gold)]" } as const;

/** The player in one line: the one thing to work on, big, then the small facts. Each leads to the rest of it. */
function FactStrip({ lead, facts }: { lead: FactProps; facts: FactProps[] }) {
  const box = (f: FactProps, className: string, body: ReactNode) =>
    f.href ? (
      <Link href={f.href} className={cn("block h-full transition-colors hover:bg-[var(--surface-3)]", FOCUS, className)}>
        {body}
      </Link>
    ) : (
      <span className={cn("block h-full", className)}>{body}</span>
    );
  return (
    <div className="grid gap-px border-b border-[var(--border)] bg-[var(--border)] @[60rem]/studio:grid-cols-[minmax(20rem,auto)_minmax(0,1fr)]">
      <div className="min-w-0 bg-[var(--surface-2)]">
        {box(lead, "px-3 py-2.5 sm:px-5", (
          <>
            <span className="block text-[13px] leading-tight text-[var(--text-secondary)]">{lead.label}</span>
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
              <b className={cn("text-[26px] font-semibold leading-tight sm:text-[30px]", lead.number ? "font-mono tabular-nums" : "font-display", lead.tone && lead.tone !== "mistake" && TONE[lead.tone])}>{lead.value}</b>
              {lead.detail && <span className={cn("whitespace-nowrap font-mono text-2xl font-bold tabular-nums", lead.tone === "mistake" && TONE.mistake)}>{lead.detail}</span>}
              {lead.name && <span className="text-[15px] font-semibold">{lead.name}</span>}
              {lead.note && <span className="whitespace-nowrap font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">{lead.note}</span>}
              {lead.href && <ChevronRight className="ml-auto h-5 w-5 shrink-0 self-center text-[var(--text-secondary)]" aria-hidden />}
            </span>
          </>
        ))}
      </div>
      <ul className={cn("grid gap-px sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none @[60rem]/studio:auto-cols-auto", facts.length === 3 ? "grid-cols-[1.5fr_1fr_1fr]" : "grid-cols-2")}>
        {facts.map((f) => (
          <li key={f.label} className="min-w-0 bg-[var(--surface-1)] max-sm:odd:last:not-nth-3:col-span-2">
            {box(f, "flex flex-col justify-center px-3 py-2 sm:px-4", (
              <>
                <span className="block truncate text-xs text-[var(--text-tertiary)]">{f.label}</span>
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <b className={cn("truncate text-[17px] font-semibold leading-tight", f.number ? "font-mono tabular-nums" : "font-display")}>{f.value}</b>
                  {f.detail && <span className="whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-secondary)]">{f.detail}</span>}
                </span>
              </>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}

const CODES: Record<string, [string, string]> = { de_dust2: ["D2", "D2"], de_anubis: ["ANU", "AB"] };

/** Column heads narrower than the map's name. */
function mapCode(map: string): Pick<BoardMatch, "code" | "codeShort"> {
  const name = mapDisplayName(map).toUpperCase();
  const [code, codeShort] = CODES[map] ?? [name.slice(0, 3), name.slice(0, 2)];
  return { code, codeShort };
}

function onRadar(map: string, p: { x: number; y: number; z: number }): BoardSituation["at"] {
  const config = radarConfigFor(map);
  if (!config) return null;
  const { x, y } = makeWorldToCanvas(config, 100)(p.x, p.y, p.z);
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}

const rateLabel = (t: TFunction, r: RateRow) => t(`raport.gracz.rates.${r.key}` as MessageKey);
