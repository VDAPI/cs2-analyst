import { Panel, Studio, StudioColumns } from "@/components/studio";
import { Badge, InfoPopover } from "@/components/ui";
import { prisma } from "@/lib/db/prisma";
import { causeAdvice, causeName } from "@/lib/findings/causes";
import {
  buildPlayerHistory,
  CAUSE_RATE,
  mapShares,
  positionRows,
  rateRows,
  strengthsAndWeaknesses,
  type PlayerHistory,
  type RateRow,
} from "@/lib/findings/player-history";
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
import { getMapConfig } from "@/lib/utils/maps";
import { cn } from "@/lib/utils/cn";
import { CauseBoard, type BoardCause, type BoardMap, type BoardMatch, type BoardSituation } from "./cause-board";
import { bestAndWorstMap, mapRows } from "./map-rows";
import { MapsPanel } from "./maps-card";
import { makeNum, shortDay, type Num } from "./num";
import { loadPlaceNames, loadWindow, refreshOneStale, type Entry, type WindowMatch } from "./load";

/** Positions listed per map. */
const POSITIONS = 6;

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
  const [matches, placeOf, norms] = await Promise.all([
    loadWindow(recent.map((e) => e.matchId), steamId),
    loadPlaceNames(userId, maps),
    getNormTable(prisma, { pools: ["pro"], map: maps.length === 1 ? maps[0] : undefined }),
  ]);
  refreshOneStale(matches);

  const history = buildPlayerHistory(matches, steamId);
  const rates = rateRows(
    {
      mech: aggregateMechanics(matches.flatMap((m) => m.mech ?? [])),
      aim: aggregateAim(matches.flatMap((m) => m.aim ?? [])),
      tactics: aggregateTactics(matches.flatMap((m) => m.tactics ?? [])),
      utility: aggregateUtility(matches.flatMap((m) => m.utility ?? [])),
    },
    (key) => proNorm(norms, key, { map: maps.length === 1 ? maps[0] : undefined })
  );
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
  /** Where the player stood at each kill and death, in radar pixels; the upper floor's picture only. */
  const spotsOf = (map: string) => {
    const config = getMapConfig(map);
    if (!config) return [];
    const at = makeWorldToCanvas(config, 1024);
    return matches
      .filter((m) => m.map === map)
      .flatMap((m) => m.match.kills)
      .filter((k) => k.attackerSteamId !== k.victimSteamId)
      .flatMap((k) => {
        const kill = k.attackerSteamId === steamId;
        const pos = kill ? k.attackerPos : k.victimPos;
        if (!pos || (config.lower && pos.z < config.lower.below)) return [];
        const p = at(pos.x, pos.y);
        return [{ x: Math.round(p.x), y: Math.round(p.y), kill }];
      });
  };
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
        maps={Object.fromEntries(maps.map((m) => [m, boardMap(m)]))}
        average={num(recent.reduce((s, e) => s + e.hltvRating, 0) / recent.length, 2)}
        costlyTotal={history.situations.length}
      />
      <Studio inset>
        <StudioColumns
          left={{
            panels: ["gracz.pro", "gracz.strony"],
            content: [
              <RatesPanel key="pro" rates={rates} t={t} num={num} />,
              <SidesPanel key="sides" matches={matches} history={history} t={t} num={num} />,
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
            radar: boardMap(r.map).config?.radarImage ?? null,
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
  const config = getMapConfig(map);
  if (!config) return null;
  const { x, y } = makeWorldToCanvas(config, 100)(p.x, p.y);
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, lower: config.lower != null && p.z < config.lower.below };
}

function boardMap(map: string): BoardMap {
  const c = getMapConfig(map);
  return {
    config: c ? { posX: c.posX, posY: c.posY, scale: c.scale, width: c.width, height: c.height, radarImage: c.radarImage } : null,
    lowerImage: c?.lower?.radarImage ?? null,
  };
}

const rateLabel = (t: TFunction, r: RateRow) => t(`raport.gracz.rates.${r.key}` as MessageKey);
const proLabel = (r: RateRow, num: Num) => `pro ${r.measured ? "" : "≈"}${num(r.pro)}%`;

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
      rounds: n,
      sample: { won: n ? `${won}/${n}` : null, hs: frags ? `${hs}/${frags}` : null },
    };
  };
  const ct = of("CT");
  const tt = of("T");
  // One half of a short match: a column of dashes would say nothing.
  const both = ct.rounds > 0 && tt.rounds > 0;
  const rows: Array<[label: string, ct: string, t: string, ctSample?: string | null, tSample?: string | null]> = [
    [t("raport.gracz.roundsWon"), ct.won, tt.won, ct.sample.won, tt.sample.won],
    // With one side played the rest repeats the profile's head.
    ...(both
      ? ([
          ["K/D", ct.kd, tt.kd],
          ["ADR", ct.adr, tt.adr],
          ["HS", ct.hs, tt.hs, ct.sample.hs, tt.sample.hs],
          ...(history.situations.length > 0 ? [[t("raport.gracz.costlyPerRound"), ct.costly, tt.costly] as [string, string, string]] : []),
        ] as Array<[string, string, string, (string | null)?, (string | null)?]>)
      : []),
  ];
  const value = "flex items-baseline gap-1.5 font-mono text-[15px] font-semibold tabular-nums";
  const small = "text-xs font-normal text-[var(--text-tertiary)]";
  return (
    <Panel
      id="gracz.strony"
      title={t("raport.gracz.sides")}
      summary={[ct.rounds > 0 && `CT ${ct.won}`, tt.rounds > 0 && `T ${tt.won}`].filter(Boolean).join(" · ")}
      bodyClassName="px-3 pb-1 sm:px-5"
      actions={
        both && (
          <span className="ml-auto flex gap-2">
            <Badge variant="ct">CT</Badge>
            <Badge variant="t">T</Badge>
          </span>
        )
      }
    >
      <dl>
        {rows.map(([label, a, b, sa, sb]) => (
          <div key={label} className={cn("grid h-10 items-center gap-2 border-t border-[var(--border)] first:border-0", both ? "grid-cols-[1fr_auto_1fr]" : "grid-cols-[1fr_auto]")}>
            {ct.rounds > 0 && (
              <dd className={cn(value, !both && "order-1")}>
                {a} {sa && <span className={small}>{sa}</span>}
              </dd>
            )}
            <dt className={cn("text-[13px] text-[var(--text-secondary)]", both && "text-center")}>{both ? label : `${label} ${ct.rounds > 0 ? "CT" : "T"}`}</dt>
            {tt.rounds > 0 && (
              <dd className={cn(value, "justify-end")}>
                {sb && <span className={small}>{sb}</span>} {b}
              </dd>
            )}
          </div>
        ))}
      </dl>
    </Panel>
  );
}

/** "Good" and "bad" only against measured pros; next to estimates it is just nearer and farther. */
function RatesPanel({ rates, t, num }: { rates: RateRow[]; t: TFunction; num: Num }) {
  const { strong, weak } = strengthsAndWeaknesses(rates);
  const measured = [...strong, ...weak].every((r) => r.measured);
  const column = (title: string, rows: RateRow[], color: string) => (
    <div className="min-w-0">
      <h3 className="mb-1 font-display text-sm font-semibold" style={{ color: measured ? color : undefined }}>{title}</h3>
      {rows.length === 0 && <p className="border-t border-[var(--border)] py-3 text-[13px] text-[var(--text-tertiary)]">–</p>}
      <dl>
        {rows.map((r) => (
          <div key={r.key} className="border-t border-[var(--border)] py-2.5">
            <dt className="truncate text-[13px] text-[var(--text-secondary)]">{rateLabel(t, r)}</dt>
            <dd className="mt-0.5 flex items-baseline justify-between gap-1 whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-tertiary)]">
              <span>
                <span className="text-[15px] font-semibold text-[var(--text-primary)]">{num(r.pct)}%</span> {r.hits}/{r.of}
              </span>
              <span>{proLabel(r, num)}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
  return (
    <Panel
      id="gracz.pro"
      title={t("raport.gracz.vsPro")}
      summary={weak[0] && `${rateLabel(t, weak[0])} ${num(weak[0].pct)}%`}
      bodyClassName="px-3 pb-2 pt-3 sm:px-5"
      actions={<InfoPopover label={t("raport.gracz.vsPro")}>{t(measured ? "raport.gracz.vsProMeasured" : "raport.gracz.vsProInfo")}</InfoPopover>}
    >
      {rates.length === 0 ? (
        <p className="py-3 text-sm text-[var(--text-tertiary)]">{t("raport.gracz.noRates")}</p>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {column(t(measured ? "raport.gracz.weak" : "raport.gracz.far"), weak, "var(--mistake)")}
          {column(t(measured ? "raport.gracz.strong" : "raport.gracz.near"), strong, "var(--good)")}
        </div>
      )}
    </Panel>
  );
}
