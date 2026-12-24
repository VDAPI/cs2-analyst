import { Panel, Studio, StudioColumns } from "@/components/studio";
import { Badge } from "@/components/ui";
import { prisma } from "@/lib/db/prisma";
import { MatchNumbers, numbersSummary } from "@/components/match/match-numbers";
import { causeAdvice, causeName } from "@/lib/findings/causes";
import {
  buildPlayerHistory,
  CAUSE_RATE,
  mapShares,
  positionRows,
  rateRows,
  type PlayerHistory,
  type RateRow,
} from "@/lib/findings/player-history";
import { loadOthersInMatches } from "@/lib/findings/match-numbers";
import { measuredNorm, numbersInMatch } from "@/lib/findings/numbers";
import { playerMetrics } from "@/lib/findings/report";
import { spreadMarks } from "@/lib/findings/deaths";
import { loadPlaceNames } from "@/lib/findings/place-names";
import { situationHref } from "@/lib/findings/situations";
import { fmtRoundTime, replayHref } from "@/lib/findings/view";
import type { Locale } from "@/lib/i18n/config";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { proNorm } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import { aggregateAim, aggregateMechanics, aggregateTactics, aggregateUtility } from "@/lib/progress/metrics";
import { makeWorldToCanvas } from "@/lib/canvas/radar";
import { radarCrop } from "@/lib/studio/radar-crop";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import { cn } from "@/lib/utils/cn";
import { CauseBoard, type BoardCause, type BoardMatch, type BoardSituation } from "./cause-board";
import { bestAndWorstMap, mapRows } from "./map-rows";
import { MapsPanel } from "./maps-card";
import { makeNum, shortDay, type Num } from "./num";
import { loadWindow, refreshOneStale, type Entry, type WindowMatch } from "./load";

/** Positions listed per map. */
const POSITIONS = 6;
/** The replay opens this many ticks before a kill or a death (3 s). */
const REPLAY_LEAD = 3 * 64;
/** Dots of up to this many events are moved apart to this distance, radar pixels. */
const SPREAD_MAX = 60;
const SPOT_GAP = 32;

/** The first tab: causes over the latest matches, sides, rates against pros, maps. `entries` newest first. */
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
  const [matches, placeOf, norms, others] = await Promise.all([
    loadWindow(recent.map((e) => e.matchId), steamId),
    loadPlaceNames(userId, maps),
    getNormTable(prisma, { pools: ["pro"], map: maps.length === 1 ? maps[0] : undefined }),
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
  const positions = positionRows(
    matches.map((m) => ({ map: m.map, sideOf: m.sideOf, kills: m.match.kills })),
    steamId,
    placeOf
  );
  /** What the listed places leave out: rarer ones and spots without a name. */
  const othersOf = (map: string) => {
    const shown = positions.filter((p) => p.map === map).slice(0, POSITIONS);
    const kills = matches.filter((m) => m.map === map).flatMap((m) => m.match.kills).filter((k) => k.attackerSteamId !== k.victimSteamId);
    return {
      kills: kills.filter((k) => k.attackerSteamId === steamId).length - shown.reduce((s, p) => s + p.kills, 0),
      deaths: kills.filter((k) => k.victimSteamId === steamId).length - shown.reduce((s, p) => s + p.deaths, 0),
    };
  };
  /** Where the player stood at each kill and death, in radar pixels; Nuke and Vertigo have both floors on one picture. */
  const spotsOf = (map: string) => {
    const config = radarConfigFor(map);
    if (!config) return [];
    const at = makeWorldToCanvas(config, 1024);
    const spots = matches
      .filter((m) => m.map === map)
      .flatMap((m) => m.match.kills.map((k) => ({ ...k, matchId: m.matchId })))
      .filter((k) => k.attackerSteamId !== k.victimSteamId)
      .map((k) => {
        const kill = k.attackerSteamId === steamId;
        const pos = kill ? k.attackerPos : k.victimPos;
        const p = at(pos.x, pos.y, pos.z);
        return {
          x: Math.round(p.x),
          y: Math.round(p.y),
          kill,
          round: k.roundNumber,
          other: kill ? null : k.attackerName,
          href: `/replay/${k.matchId}?round=${k.roundNumber}&tick=${k.tick - REPLAY_LEAD}&player=${steamId}`,
        };
      });
    // Two events on one spot must both be in reach; over many matches the crowd itself is the message.
    const gap = spots.length <= SPREAD_MAX ? SPOT_GAP : 0;
    return spreadMarks(spots, gap).map((p, i) => ({ ...spots[i], x: Math.round(p.x), y: Math.round(p.y) }));
  };
  const bothSides = (["CT", "T"] as const).every((side) => matches.some((m) => m.rounds.some((r) => r.side === side)));
  const rows = mapRows(entries);
  const { best, worst } = bestAndWorstMap(rows);

  return (
    <div className="space-y-4">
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
            rate: rate ? { label: rateLabel(t, rate), pct: `${num(rate.pct)}%`, sample: `${rate.hits}/${rate.of}`, pro: proLabel(rate, num) } : null,
          };
        })}
        maps={Object.fromEntries(maps.map((m) => [m, radarConfigFor(m)]))}
        average={num(recent.reduce((s, e) => s + e.hltvRating, 0) / recent.length, 2)}
        costlyTotal={history.situations.length}
      />
      <Studio inset>
        <StudioColumns
          left={{
            panels: bothSides ? ["gracz.pro", "gracz.strony"] : ["gracz.pro"],
            content: [
              <Panel key="pro" id="gracz.pro" title={t("raport.gora.numbers.title")} summary={numbersSummary(numbers, { t, locale })} className="grow-0">
                <MatchNumbers numbers={numbers} name={recent.at(-1)?.name ?? ""} i18n={{ t, locale }} crowd stacked />
              </Panel>,
              // One side of a short match would only repeat its score.
              bothSides && <SidesPanel key="sides" matches={matches} history={history} t={t} num={num} />,
            ],
          }}
          right={{ panels: ["gracz.mapy"], content: <MapsPanel
          maps={rows.map((r) => ({
            others: othersOf(r.map),
            map: r.map,
            name: mapDisplayName(r.map),
            record: `${r.wins}:${r.losses}`,
            rating: num(r.rating, 2),
            mark: r.map === best ? "best" : r.map === worst ? "worst" : null,
            positions: positions.filter((p) => p.map === r.map).slice(0, POSITIONS),
            spots: spotsOf(r.map),
            radar: radarConfigFor(r.map)?.radarImage ?? null,
            crop: radarCrop(r.map),
          }))}
        /> }}
        />
      </Studio>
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
const proLabel = (r: RateRow, num: Num) => `pro ${r.measured ? "" : "≈"}${num(r.pro)}%`;

/** Shown only when both sides were played. */
function SidesPanel({ matches, history, t, num }: { matches: WindowMatch[]; history: PlayerHistory; t: TFunction; num: Num }) {
  const ready = matches.map((_, i) => history.costly[i] != null);
  const of = (side: "CT" | "T") => {
    const rounds = matches.flatMap((m, i) => m.rounds.filter((r) => r.side === side).map((r) => ({ ...r, judged: ready[i] })));
    const n = rounds.length;
    const sum = (f: (r: (typeof rounds)[number]) => number) => rounds.reduce((s, r) => s + f(r), 0);
    const won = sum((r) => Number(r.won));
    const frags = sum((r) => r.frags.length);
    const hs = sum((r) => r.frags.filter((k) => k.headshot).length);
    const judged = sum((r) => Number(r.judged));
    const costly = history.situations.filter((s) => s.side === side).length;
    return {
      won: n ? `${num((won / n) * 100)}%` : "–",
      kd: n ? `${frags}/${sum((r) => r.deaths)}` : "–",
      adr: n ? num(sum((r) => r.damage) / n) : "–",
      hs: frags ? `${num((hs / frags) * 100)}%` : "–",
      costly: judged ? num(costly / judged, 2) : "–",
      sample: { won: n ? `${won}/${n}` : null, hs: frags ? `${hs}/${frags}` : null },
    };
  };
  const ct = of("CT");
  const tt = of("T");
  const rows: Array<[label: string, ct: string, t: string, ctSample?: string | null, tSample?: string | null]> = [
    [t("raport.gracz.roundsWon"), ct.won, tt.won, ct.sample.won, tt.sample.won],
    ["K/D", ct.kd, tt.kd],
    ["ADR", ct.adr, tt.adr],
    ["HS", ct.hs, tt.hs, ct.sample.hs, tt.sample.hs],
  ];
  if (history.situations.length > 0) rows.push([t("raport.gracz.costlyPerRound"), ct.costly, tt.costly]);
  const value = "flex items-baseline gap-1.5 font-mono text-[15px] font-semibold tabular-nums";
  const small = "text-xs font-normal text-[var(--text-tertiary)]";
  return (
    <Panel
      id="gracz.strony"
      title={t("raport.gracz.sides")}
      summary={`CT ${ct.won} · T ${tt.won}`}
      bodyClassName="px-3 pb-1 sm:px-5"
      actions={
        <span className="ml-auto flex gap-2">
          <Badge variant="ct">CT</Badge>
          <Badge variant="t">T</Badge>
        </span>
      }
    >
      <dl>
        {rows.map(([label, a, b, sa, sb]) => (
          <div key={label} className="grid h-10 grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-[var(--border)] first:border-0">
            <dd className={value}>
              {a} {sa && <span className={small}>{sa}</span>}
            </dd>
            <dt className="text-center text-[13px] text-[var(--text-secondary)]">{label}</dt>
            <dd className={cn(value, "justify-end")}>
              {sb && <span className={small}>{sb}</span>} {b}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
