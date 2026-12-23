import Link from "next/link";
import { Play } from "lucide-react";
import { Badge, Card, InfoPopover } from "@/components/ui";
import { MapThumb, ResultBadge, resultColor } from "@/components/match";
import { WeaponBarChart } from "@/components/charts/lazy-charts";
import { positionRows, type PositionRow } from "@/lib/findings/player-history";
import { loadPlaceNames } from "@/lib/findings/place-names";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { spotMeans, spotVerdict } from "@/lib/team/spot-stats";
import { BUY_TYPE_COLORS } from "@/lib/utils/buyType";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { loadBuys, loadGrenades, loadKills, loadPositions, type Entry } from "./load";
import { bestAndWorstMap, mapRows } from "./map-rows";
import { makeNum } from "./num";
import { BUY_GROUPS, clutchStats, economyStats, multiKills, ratio, share, styleStats, weaponName, weaponStats } from "./profile-stats";

/** Every tab reads the whole library, not just the overview's latest matches. */
interface TabProps {
  entries: Entry[];
  steamId: string;
  userId: string;
  t: TFunction;
  locale: Locale;
}

const TABLE = "overflow-hidden p-0 md:p-0";
const orDash = (v: number | null, f: (n: number) => string) => (v == null ? "–" : f(v));
/** Rating and K/D: ≥ 1.2 good, < 0.8 weak. */
const ratingColor = (v: number) => (v >= 1.2 ? "text-[var(--good)]" : v < 0.8 ? "text-[var(--mistake)]" : "text-[var(--text-primary)]");

function Empty({ t }: { t: TFunction }) {
  return <p className="py-10 text-center text-sm text-[var(--text-tertiary)]">{t("raport.gracz.emptyTab")}</p>;
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h2 className="font-display text-lg font-semibold">{children}</h2>;
}

/** Several numbers on one card, instead of a card per number. */
function Facts({ children, dense }: { children: React.ReactNode; dense?: boolean }) {
  return (
    <Card>
      <dl className={cn("grid gap-x-4 gap-y-5", dense ? "grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(5rem,1fr))]" : "grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]")}>{children}</dl>
    </Card>
  );
}

function Fact({ label, value, hint, note, color }: { label: string; value: React.ReactNode; hint?: string; note?: string; color?: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
        {color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />}
        {label}
      </dt>
      <dd className="mt-0.5 font-mono text-xl font-semibold tabular-nums">
        {value}
        {hint && <span className="ml-2 text-xs font-normal text-[var(--text-tertiary)]">{hint}</span>}
        {note && <span className="block font-sans text-xs font-normal text-[var(--text-tertiary)]">{note}</span>}
      </dd>
    </div>
  );
}

function MapCell({ map, href }: { map: string; href?: string }) {
  const name = <span className="truncate font-medium text-[var(--text-primary)]">{mapDisplayName(map)}</span>;
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <MapThumb map={map} size="sm" />
      {href ? (
        <Link href={href} className="flex min-h-11 min-w-0 items-center hover:underline md:min-h-0">
          {name}
        </Link>
      ) : (
        name
      )}
    </div>
  );
}

export function MatchesTab({ entries, t, locale }: TabProps) {
  const num = makeNum(locale);
  const sum = (f: (e: Entry) => number) => entries.reduce((s, e) => s + f(e), 0);
  const [kills, deaths, assists] = [sum((e) => e.kills), sum((e) => e.deaths), sum((e) => e.assists)];
  const wins = entries.filter((e) => e.result === "W").length;
  const firsts = { won: sum((e) => e.firstKills), all: sum((e) => e.firstKills + e.firstDeaths) };
  const n = entries.length;
  return (
    <div className="space-y-4">
      <Facts>
        <Fact label={t("raport.gracz.wonMatches")} value={`${num((wins / n) * 100)}%`} hint={`${wins}/${n}`} />
        <Fact label={t("raport.gracz.rating")} value={num(sum((e) => e.hltvRating) / n, 2)} />
        <Fact label="K/D" value={num(ratio(kills, deaths) ?? 0, 2)} hint={`${kills}/${deaths}/${assists}`} />
        <Fact label="ADR" value={num(sum((e) => e.adr) / n)} />
        <Fact label="HS" value={`${num(sum((e) => e.hsPercent * e.kills) / Math.max(1, kills))}%`} />
        <Fact
          label={t("raport.gracz.rates.opening")}
          value={orDash(share(firsts.won, firsts.all), (v) => `${num(v)}%`)}
          hint={`${firsts.won}/${firsts.all}`}
        />
        {/* Disjoint from assists by design, see CLAUDE.md. */}
        <Fact label={t("raport.gracz.flashAssists")} value={sum((e) => e.flashAssists)} note={t("raport.gracz.flashAssistsHint")} />
      </Facts>
      <Card className={TABLE}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t("raport.gracz.map")}</th>
                <th scope="col">{t("raport.gracz.date")}</th>
                <th scope="col">{t("raport.gracz.score")}</th>
                <th scope="col">K</th>
                <th scope="col">D</th>
                <th scope="col">A</th>
                <th scope="col">ADR</th>
                <th scope="col">{t("raport.gracz.rating")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td>
                    <MapCell map={e.map} href={`/matches/${e.matchId}`} />
                  </td>
                  <td className="text-[var(--text-tertiary)]">{formatDate(e.date)}</td>
                  <td className="text-[var(--text-primary)]">
                    <ResultBadge result={e.result} className="mr-2" />
                    <span style={{ color: resultColor(e.result) }}>{e.own}</span>:{e.enemy}
                  </td>
                  <td className="text-[var(--text-primary)]">{e.kills}</td>
                  <td>{e.deaths}</td>
                  <td>{e.assists}</td>
                  <td className="text-[var(--text-primary)]">{num(e.adr)}</td>
                  <td className={cn("font-semibold", ratingColor(e.hltvRating))}>{num(e.hltvRating, 2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/** Places shown per map. */
const PLACES = 14;

export async function MapsTab({ entries, steamId, userId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const rows = mapRows(entries);
  const { best, worst } = bestAndWorstMap(rows);
  const [matches, placeOf] = await Promise.all([loadPositions(userId, steamId), loadPlaceNames(userId, rows.map((r) => r.map))]);
  const positions = positionRows(matches, steamId, placeOf);
  const meanOf = spotMeans(positions);
  return (
    <div className="space-y-4">
      <Card className={TABLE}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t("raport.gracz.map")}</th>
                <th scope="col">{t("raport.gracz.matches")}</th>
                <th scope="col">{t("raport.gracz.won")}</th>
                <th scope="col">K/D</th>
                <th scope="col">ADR</th>
                <th scope="col">{t("raport.gracz.rating")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.map}>
                  <td>
                    <MapCell map={m.map} />
                  </td>
                  <td>{m.matches}</td>
                  <td className="text-[var(--text-primary)]">{num((m.wins / m.matches) * 100)}%</td>
                  <td className="text-[var(--text-primary)]">{num(m.kd, 2)}</td>
                  <td className="text-[var(--text-primary)]">{num(m.adr)}</td>
                  <td>
                    <span className={cn("font-semibold", ratingColor(m.rating))}>{num(m.rating, 2)}</span>
                    {m.map === best && <Badge variant="success" className="ml-2 font-sans">{t("raport.gracz.best")}</Badge>}
                    {m.map === worst && <Badge variant="error" className="ml-2 font-sans">{t("raport.gracz.worst")}</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {rows.map((m) => (
          <PlacesTable key={m.map} map={m.map} rows={positions.filter((p) => p.map === m.map).slice(0, PLACES)} meanOf={meanOf} t={t} />
        ))}
      </div>
    </div>
  );
}

/** Kills and deaths per place; the ones clearly better or worse than the player's own average on that map and side are coloured. */
function PlacesTable({ map, rows, meanOf, t }: { map: string; rows: PositionRow[]; meanOf: ReturnType<typeof spotMeans>; t: TFunction }) {
  if (rows.length === 0) return null;
  return (
    <Card className={TABLE}>
      <div className="flex min-h-11 items-center justify-between px-4 pt-1">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-base font-semibold">{t("raport.gracz.positions")} {mapDisplayName(map)}</h2>
          <InfoPopover label={t("raport.gracz.positions")}>{t("raport.gracz.positionsInfo")}</InfoPopover>
        </div>
        <Link href={`/callouts?map=${map}`} className="inline-flex min-h-11 items-center text-xs text-[var(--accent-hover)] hover:underline">
          {t("raport.gracz.positionMap")}
        </Link>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">{t("raport.gracz.position")}</th>
              <th scope="col">{t("raport.gracz.side")}</th>
              <th scope="col">{t("raport.gracz.kills")}</th>
              <th scope="col">{t("raport.gracz.deathsCol")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const verdict = spotVerdict(r, meanOf(r));
              const color = verdict === "bad" ? "text-[var(--mistake)]" : verdict === "good" ? "text-[var(--good)]" : "text-[var(--text-primary)]";
              return (
                <tr key={`${r.side}|${r.place}`}>
                  <td className="font-medium">{r.place}</td>
                  <td className={r.side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]"}>{r.side}</td>
                  <td className={color}>{r.kills}</td>
                  <td className={color}>{r.deaths}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export async function WeaponsTab({ userId, steamId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const data = weaponStats(await loadKills(userId, steamId));
  if (data.length === 0) return <Empty t={t} />;
  return (
    <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <WeaponBarChart data={data} />
      <Card className={TABLE}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t("raport.gracz.weapon")}</th>
                <th scope="col">{t("raport.gracz.kills")}</th>
                <th scope="col">HS</th>
              </tr>
            </thead>
            <tbody>
              {data.map((w) => (
                <tr key={w.weapon}>
                  <td className="font-medium text-[var(--text-primary)]">{w.displayName}</td>
                  <td className="text-[var(--text-primary)]">{w.kills}</td>
                  <td>
                    {num(w.hsPercent)}% <span className="text-xs text-[var(--text-tertiary)]">{w.headshots}/{w.kills}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export async function EconomyTab({ entries, userId, steamId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const [matches, buys] = await Promise.all([loadKills(userId, steamId), loadBuys(entries.map((e) => e.matchId))]);
  const { groups, antiEco, saves } = economyStats(matches, buys, steamId);
  if (BUY_GROUPS.every((g) => groups[g].rounds === 0)) return <Empty t={t} />;
  const pct = (a: number, b: number) => orDash(share(a, b), (v) => `${num(v)}%`);
  return (
    <div className="space-y-4">
      <Card className={TABLE}>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{t("raport.gracz.buy")}</th>
                <th scope="col">{t("raport.gracz.roundsCol")}</th>
                <th scope="col">{t("raport.gracz.won")}</th>
                <th scope="col">K/D</th>
                <th scope="col">ADR</th>
                <th scope="col">HS</th>
              </tr>
            </thead>
            <tbody>
              {BUY_GROUPS.map((key) => {
                const g = groups[key];
                return (
                  <tr key={key} className={g.rounds === 0 ? "opacity-50" : undefined}>
                    <td className="font-semibold" style={{ color: BUY_TYPE_COLORS[key] }}>{t(`raport.gracz.buys.${key}`)}</td>
                    <td>{g.rounds}</td>
                    <td className="text-[var(--text-primary)]">{pct(g.won, g.rounds)}</td>
                    <td className="text-[var(--text-primary)]">{orDash(ratio(g.kills, g.deaths), (v) => num(v, 2))}</td>
                    <td className="text-[var(--text-primary)]">{g.rounds ? num(g.damage / g.rounds) : "–"}</td>
                    <td>{pct(g.headshots, g.kills)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Facts>
        <Fact label={t("raport.gracz.antiEco")} value={pct(antiEco.won, antiEco.rounds)} hint={`${antiEco.won}/${antiEco.rounds}`} />
        <Fact label={t("raport.gracz.saves")} value={saves.count} />
        <Fact label={t("raport.gracz.savedValue")} value={saves.count ? `$${num(saves.equipment / saves.count)}` : "–"} />
        <Fact label={t("raport.gracz.goodSaves")} value={pct(saves.paidOff, saves.count)} note={t("raport.gracz.goodSavesHint")} />
      </Facts>
    </div>
  );
}

const NADES = [
  { key: "FLASH", types: ["FLASH"], color: "var(--flash)" },
  { key: "HE", types: ["HE"], color: "var(--he)" },
  { key: "MOLOTOV", types: ["MOLOTOV", "INCENDIARY"], color: "var(--molotov)" },
  { key: "SMOKE", types: ["SMOKE"], color: "var(--smoke)" },
  { key: "DECOY", types: ["DECOY"], color: "var(--decoy)" },
] as const;

export async function UtilityTab({ userId, steamId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const thrown = await loadGrenades(userId, steamId);
  if (thrown.length === 0) return <Empty t={t} />;
  return (
    <Facts>
      {NADES.map(({ key, types, color }) => {
        const rows = thrown.filter((g) => (types as readonly string[]).includes(g.grenadeType));
        const n = rows.reduce((s, g) => s + g._count._all, 0);
        if (n === 0) return null;
        const flash = key === "FLASH";
        const total = rows.reduce((s, g) => s + ((flash ? g._sum.playersFlashed : g._sum.damageDealt) ?? 0), 0);
        const effect = flash ? `${num(total / n, 2)} ${t("raport.gracz.blinded")}` : key === "HE" || key === "MOLOTOV" ? `${num(total / n)} HP ${t("raport.gracz.perNade")}` : undefined;
        return <Fact key={key} label={t(`raport.gracz.nades.${key}`)} value={n} note={effect} color={color} />;
      })}
    </Facts>
  );
}

export async function ClutchTab({ userId, steamId, t }: TabProps) {
  const matches = await loadKills(userId, steamId);
  const clutch = clutchStats(matches, steamId);
  const multi = multiKills(matches);
  if (clutch.attempted === 0 && multi.length === 0) return <Empty t={t} />;
  const kills = (n: number) => multi.filter((r) => r.count === n).length;
  return (
    <div className="space-y-4">
      <Facts dense>
        <Fact label="Clutche" value={`${clutch.won}/${clutch.attempted}`} color="var(--good)" />
        {([1, 2, 3, 4, 5] as const).map((size) => (
          <Fact key={size} label={`1v${size}`} value={clutch.bySize[size].attempted ? `${clutch.bySize[size].won}/${clutch.bySize[size].attempted}` : "–"} />
        ))}
        <Fact label="3K" value={kills(3)} />
        <Fact label="4K" value={kills(4)} />
        <Fact label="Ace" value={multi.filter((r) => r.count >= 5).length} />
      </Facts>
      {multi.length > 0 && (
        <Card className={TABLE}>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">{t("raport.gracz.map")}</th>
                  <th scope="col">{t("raport.gracz.date")}</th>
                  <th scope="col">{t("raport.gracz.round")}</th>
                  <th scope="col">{t("raport.gracz.kills")}</th>
                  <th scope="col">HS</th>
                  <th scope="col" className="!text-left">{t("raport.gracz.weapons")}</th>
                  <th scope="col"><span className="sr-only">{t("raport.gracz.inReplay")}</span></th>
                </tr>
              </thead>
              <tbody>
                {multi.map((r) => (
                  <tr key={`${r.matchId}-${r.roundNumber}`}>
                    <td>
                      <MapCell map={r.map} href={`/matches/${r.matchId}`} />
                    </td>
                    <td className="text-[var(--text-tertiary)]">{formatDate(r.date)}</td>
                    <td>R{r.roundNumber}</td>
                    <td>
                      <Badge variant={r.count >= 5 ? "lime" : r.count === 4 ? "default" : "neutral"}>{r.count >= 5 ? "ACE" : `${r.count}K`}</Badge>
                    </td>
                    <td>{r.headshots}/{r.count}</td>
                    <td className="!text-left text-xs">{[...new Set(r.weapons)].map(weaponName).join(", ")}</td>
                    <td>
                      <Link
                        href={`/replay/${r.matchId}?round=${r.roundNumber}&tick=${r.tick}&player=${steamId}`}
                        className="inline-flex min-h-11 items-center gap-1.5 font-sans text-xs text-[var(--accent-hover)] hover:underline md:min-h-0"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden /> {t("raport.gracz.inReplay")}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

export async function StyleTab({ userId, steamId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const s = styleStats(await loadKills(userId, steamId), steamId);
  if (s.kills + s.deaths === 0) return <Empty t={t} />;
  const card = (label: string, n: number, of: number, digits = 0) => (
    <Fact label={label} value={orDash(share(n, of), (v) => `${num(v, digits)}%`)} hint={`${n}/${of}`} />
  );
  return (
    <div className="space-y-4">
      <Heading>{t("raport.gracz.trades")}</Heading>
      <Facts>
        {card(t("raport.gracz.tradeKills"), s.tradeKills, s.kills)}
        {card(t("raport.gracz.tradedDeaths"), s.tradedDeaths, s.deaths)}
        <Fact
          label={t("raport.gracz.pace")}
          value={orDash(s.paceS, (v) => `${num(v, 1)} s`)}
          note={t("raport.gracz.paceHint")}
        />
      </Facts>
      <Heading>{t("raport.gracz.specialKills")}</Heading>
      <Facts>
        {card(t("raport.gracz.wallbang"), s.wallbangs, s.kills, 1)}
        {card(t("raport.gracz.throughSmoke"), s.throughSmoke, s.kills, 1)}
        {card(t("raport.gracz.noScope"), s.noScopes, s.kills, 1)}
      </Facts>
    </div>
  );
}
