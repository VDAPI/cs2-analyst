import Link from "next/link";
import { Panel, PanelGroup, Studio, StudioColumns } from "@/components/studio";
import { prisma } from "@/lib/db/prisma";
import { MatchNumbers, numbersSummary } from "@/components/match/match-numbers";
import { causeAdvice, causeName } from "@/lib/findings/causes";
import { loadOthersInMatches } from "@/lib/findings/match-numbers";
import { measuredNorm, numbersInMatch } from "@/lib/findings/numbers";
import { buildPlayerHistory, CAUSE_RATE, mapShares, rateRows, type RateRow } from "@/lib/findings/player-history";
import { sideNumbers, sideRows, skillLanes, usualRole } from "@/lib/findings/player-portrait";
import { playerMetrics } from "@/lib/findings/report";
import { loadPlaceNames } from "@/lib/findings/place-names";
import { situationHref } from "@/lib/findings/situations";
import { fmtRoundTime, replayHref } from "@/lib/findings/view";
import type { Locale } from "@/lib/i18n/config";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { proNorm } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import { aggregateAim, aggregateMechanics, aggregateTactics, aggregateUtility } from "@/lib/progress/metrics";
import { makeWorldToCanvas } from "@/lib/canvas/radar";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import { InfoPopover } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { CauseBoard, type BoardCause, type BoardMatch, type BoardSituation } from "./cause-board";
import { bestAndWorstMap, mapRows } from "./map-rows";
import { MatchFocusProvider } from "./match-focus";
import { makeNum, shortDay } from "./num";
import { loadRoles, loadWindow, refreshOneStale, type Entry } from "./load";
import { placesOf } from "./place-maps";
import { PlacesInMatch } from "./places-in-match";
import { PlacesPanel } from "./places-panel";
import { share } from "./profile-stats";
import { roleNames, SidesPanel } from "./sides-panel";

/** Places listed per map: with more kills, and with more deaths. */
const PLACES = 5;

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
  const [matches, placeOf, norms, roles, others] = await Promise.all([
    loadWindow(recent.map((e) => e.matchId), steamId),
    loadPlaceNames(userId, maps),
    getNormTable(prisma, { pools: ["pro"], map: maps.length === 1 ? maps[0] : undefined }),
    loadRoles(entries.map((e) => e.matchId), steamId, userId),
    loadOthersInMatches(prisma, recent.map((e) => e.matchId), steamId),
  ]);
  refreshOneStale(matches);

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
    crowd: true,
  });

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
  const facts: FactProps[] = [
    ...(bothSides ? [] : [{ label: t("raport.gracz.role"), value: roleNames(role.CT ?? role.T, t) || "–" }]),
    worst
      ? { label: t("raport.gracz.costsMost"), value: t(causeName(worst.cause)), detail: `×${worst.total}`, href: "#koszty", mistake: true }
      : { label: t("raport.gracz.costlyFull"), value: history.costly.every((c) => c == null) ? "–" : "0", number: true },
    {
      label: t(rows.length === 1 ? "raport.gracz.map" : marks.best ? "raport.gracz.bestMap" : "raport.gracz.topMap"),
      value: mapDisplayName(top.map),
      detail: `${num(top.rating, 2)} · ${top.wins}:${top.losses}`,
      href: "#miejsca",
    },
    { label: t("raport.gracz.rates.opening"), value: firstsWon == null ? "–" : `${num(firstsWon)}%`, detail: `${firsts.won}/${firsts.all}`, number: true, href: `${path}?tab=mecze` },
    { label: t("raport.gracz.clutches"), value: `${sum((e) => e.clutchWins)}/${sum((e) => e.clutchAttempts)}`, number: true, href: `${path}?tab=clutche` },
    { label: t("raport.gracz.multi"), value: String(rounds.filter((r) => r.frags.length >= 3).length), number: true, href: `${path}?tab=clutche` },
  ];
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

  return (
    <MatchFocusProvider>
      <Studio inset>
        <FactStrip facts={facts} />
        {bothSides && lanesPanel ? (
          <StudioColumns
            className="border-b border-[var(--border)]"
            left={{ panels: ["gracz.strony"], content: <SidesPanel rows={sideRows(sides.CT, sides.T)} numbers={sides} roles={role} t={t} num={num} /> }}
            right={{ panels: ["gracz.miejsce"], content: lanesPanel }}
          />
        ) : (
          lanesPanel
        )}
        <PanelGroup panels={["gracz.koszty", "gracz.mapy", "gracz.pro"]}>
          <div id="koszty" className="scroll-mt-16 border-b border-[var(--border)]">
            <Panel id="gracz.koszty" title={t(entries.length > 1 ? "raport.gracz.grid" : "raport.gracz.gridOne")} summary={`${t("raport.gracz.costly")} ${history.situations.length}`}>
              <CauseBoard
                steamId={steamId}
                matches={recent.map((e, i): BoardMatch => ({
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
                }))}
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
                    name: t(causeName(c.cause)),
                    advice: t(causeAdvice(c.cause)),
                    counts: c.counts,
                    total: c.total,
                    situations: c.situations,
                    maps: mapShares(
                      c.situations.map((i) => history.situations[i]),
                      recent.map((e, i) => (history.costly[i] == null ? null : e.map))
                    ).map((s) => ({ map: s.map, perMatch: num(s.perMatch, 1) })),
                    rate: rate ? { label: rateLabel(t, rate), pct: `${num(rate.pct)}%`, sample: `${rate.hits}/${rate.of}`, pro: rate.measured ? `pro ${num(rate.pro)}%` : null } : null,
                  };
                })}
                maps={Object.fromEntries(maps.map((m) => [m, radarConfigFor(m)]))}
                average={num(recent.reduce((s, e) => s + e.hltvRating, 0) / recent.length, 2)}
                costlyTotal={history.situations.length}
              />
            </Panel>
          </div>
          <div id="miejsca" className="scroll-mt-16 border-b border-[var(--border)]">
            <PlacesPanel
              steamId={steamId}
              dates={Object.fromEntries(entries.map((e) => [e.matchId, shortDay(e.date)]))}
              maps={rows.map((row) => placesOf({ row, marks, matches: [...matches].reverse().map((m) => ({ ...m, kills: m.match.kills })), steamId, placeOf, num, shown: PLACES }))}
            />
          </div>
          <Panel id="gracz.pro" title={t("raport.gora.numbers.title")} summary={numbersSummary(numbers, { t, locale })}>
            <MatchNumbers numbers={numbers} name={recent.at(-1)?.name ?? ""} i18n={{ t, locale }} crowd />
          </Panel>
        </PanelGroup>
      </Studio>
    </MatchFocusProvider>
  );
}

interface FactProps {
  label: string;
  value: string;
  detail?: string;
  href?: string;
  /** Set in the numbers' font. */
  number?: boolean;
  mistake?: boolean;
}

/** The player in one line: what costs most, the map, first duels, clutches. Each leads to the rest of it. */
/** One match: "3.", or "8–9." when two players share the places. */
const onePlace = (place: number) => `${[...new Set([Math.floor(place), Math.ceil(place)])].join("–")}.`;

function FactStrip({ facts }: { facts: FactProps[] }) {
  return (
    <ul className="grid grid-cols-2 border-b border-[var(--border)] sm:grid-cols-6 @[60rem]/studio:flex">
      {facts.map((f) => {
        const body = (
          <>
            <span className="block truncate text-[13px] text-[var(--text-tertiary)]">{f.label}</span>
            <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <b className={cn("truncate leading-tight", f.number ? "font-mono text-xl font-semibold tabular-nums" : "font-display text-xl font-semibold")}>{f.value}</b>
              {f.detail && <span className={cn("whitespace-nowrap font-mono text-[13px] tabular-nums", f.mistake ? "text-base font-bold text-[var(--mistake)]" : "text-[var(--text-secondary)]")}>{f.detail}</span>}
            </span>
          </>
        );
        const box = "block h-full px-3 py-2.5 sm:px-5";
        return (
          <li key={f.label} className="min-w-0 border-[var(--border)] first:col-span-2 sm:col-span-2 sm:nth-[n+4]:col-span-3 @max-[60rem]/studio:border-b @[60rem]/studio:flex-auto @[60rem]/studio:border-l @[60rem]/studio:first:border-l-0">
            {f.href ? (
              <Link href={f.href} className={cn(box, "transition-colors hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none")}>
                {body}
              </Link>
            ) : (
              <span className={box}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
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
