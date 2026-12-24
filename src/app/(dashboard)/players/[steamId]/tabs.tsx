import Link from "next/link";
import { MapThumb, ResultBadge, resultColor } from "@/components/match";
import { Panel, PanelGroup, ReplayLink, Studio, StudioColumns } from "@/components/studio";
import { Badge, InfoPopover } from "@/components/ui";
import { loadPlaceNames } from "@/lib/findings/place-names";
import { sideStyle, type SideStyle } from "@/lib/findings/player-portrait";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { weaponClass } from "@/lib/norms/norms";
import { aggregateUtility } from "@/lib/progress/metrics";
import { METERS_PER_UNIT } from "@/lib/roles/view";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { loadBuys, loadGrenades, loadKills, loadPositions, loadProfiles, loadUtility, type Entry } from "./load";
import { bestAndWorstMap, mapRows } from "./map-rows";
import { makeNum, shortDay } from "./num";
import { placesOf } from "./place-maps";
import { PlacesPanel } from "./places-panel";
import { BUY_GROUPS, clutchStats, economyStats, multiKills, ratio, share, styleStats, weaponName, weaponStats } from "./profile-stats";

/** Every tab reads the whole library, not just the overview's latest matches. */
interface TabProps {
  entries: Entry[];
  steamId: string;
  userId: string;
  t: TFunction;
  locale: Locale;
}

const orDash = (v: number | null, f: (n: number) => string) => (v == null ? "–" : f(v));

function Empty({ t }: { t: TFunction }) {
  return <p className="py-10 text-center text-sm text-[var(--text-tertiary)]">{t("raport.gracz.emptyTab")}</p>;
}

/** The tab's result in one line, split by hairlines. */
function FactLine({ children }: { children: React.ReactNode }) {
  return (
    <dl className="grid grid-cols-2 gap-px border-b border-[var(--border)] bg-[var(--border)] last:border-b-0 sm:grid-cols-3 @[60rem]/studio:flex [&>div]:bg-[var(--surface-1)] [&>div:last-child:nth-child(odd)]:col-span-2 sm:[&>div:last-child:nth-child(odd)]:col-span-1 @[60rem]/studio:[&>div]:flex-1">
      {children}
    </dl>
  );
}

function Fact({ label, value, hint, info }: { label: string; value: React.ReactNode; hint?: string; info?: string }) {
  return (
    <div className="min-w-0 px-3 py-2.5 sm:px-5">
      <dt className="flex min-h-6 items-center gap-2 text-[13px] leading-tight sm:whitespace-nowrap text-[var(--text-tertiary)]">
        {label}
        {info && <InfoPopover label={label}>{info}</InfoPopover>}
      </dt>
      <dd className="flex flex-wrap items-baseline gap-x-2 font-mono text-xl font-semibold tabular-nums">
        {value}
        {hint && <span className="whitespace-nowrap text-[13px] font-normal text-[var(--text-secondary)]">{hint}</span>}
      </dd>
    </div>
  );
}

/** A share of a whole as a bar; `of` = 1 for the full width. */
function Bar({ value, color = "var(--text-secondary)", className }: { value: number; color?: string; className?: string }) {
  return (
    <span aria-hidden className={cn("block h-2 min-w-0 overflow-hidden rounded-full bg-[var(--surface-3)]", className)}>
      <i className="block h-full rounded-full" style={{ width: `${Math.min(1, value) * 100}%`, background: color }} />
    </span>
  );
}

const TABLE = "w-full text-sm [&_td]:border-t [&_td]:border-[var(--border)] [&_td]:px-1.5 [&_td]:text-right [&_td]:font-mono [&_td]:tabular-nums [&_th]:h-9 [&_th]:px-1.5 [&_th]:text-right [&_th]:text-xs [&_th]:font-normal [&_th]:text-[var(--text-tertiary)] sm:[&_td]:px-3 sm:[&_th]:px-3 [&_tr>*:first-child]:pl-3 [&_tr>*:first-child]:text-left sm:[&_tr>*:first-child]:pl-5 [&_tr>*:last-child]:pr-3 sm:[&_tr>*:last-child]:pr-5";
/** Replay in every row: violet outline, so a list is not a wall of buttons. */
const QUIET = "border border-[var(--accent)]/40 bg-transparent text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)]";
const small = "text-xs font-normal text-[var(--text-tertiary)]";

/** Map with the day under it, a way into the match. */
function MatchCell({ map, date, href }: { map: string; date: Date; href: string }) {
  return (
    <Link href={href} className="flex min-h-12 min-w-0 items-center gap-3 rounded-lg hover:underline focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none">
      <MapThumb map={map} size="sm" className="max-sm:hidden" />
      <span className="min-w-0 font-sans leading-tight">
        <span className="block truncate font-semibold">{mapDisplayName(map)}</span>
        <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{shortDay(date)}</span>
      </span>
    </Link>
  );
}

export function MatchesTab({ entries, t, locale }: TabProps) {
  const num = makeNum(locale);
  const sum = (f: (e: Entry) => number) => entries.reduce((s, e) => s + f(e), 0);
  const [kills, deaths, assists] = [sum((e) => e.kills), sum((e) => e.deaths), sum((e) => e.assists)];
  const wins = entries.filter((e) => e.result === "W").length;
  const firsts = { won: sum((e) => e.firstKills), all: sum((e) => e.firstKills + e.firstDeaths) };
  const n = entries.length;
  const most = Math.max(...entries.map((e) => e.hltvRating));
  return (
    <Studio inset>
      <FactLine>
        <Fact label={t("raport.gracz.wonMatches")} value={`${wins}/${n}`} hint={n > 1 ? `${num((wins / n) * 100)}%` : undefined} />
        <Fact label="K/D/A" value={`${kills}/${deaths}/${assists}`} hint={num(ratio(kills, deaths) ?? 0, 2)} />
        <Fact label={t("raport.gracz.rates.opening")} value={orDash(share(firsts.won, firsts.all), (v) => `${num(v)}%`)} hint={`${firsts.won}/${firsts.all}`} />
        {/* Disjoint from assists by design, see CLAUDE.md. */}
        <Fact label={t("raport.gracz.flashAssists")} value={sum((e) => e.flashAssists)} info={t("raport.gracz.flashAssistsHint")} />
      </FactLine>
      <table className={TABLE}>
        <thead>
          <tr>
            <th scope="col">{t("raport.gracz.map")}</th>
            <th scope="col">{t("raport.gracz.score")}</th>
            <th scope="col">K/D/A</th>
            <th scope="col">ADR</th>
            <th scope="col" className="max-sm:hidden">HS</th>
            <th scope="col" className="w-0 sm:w-[30%]">{t("raport.gracz.rating")}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e) => (
            <tr key={e.id} className="hover:bg-[var(--surface-2)]">
              <td>
                <MatchCell map={e.map} date={e.date} href={`/matches/${e.matchId}`} />
              </td>
              <td className="whitespace-nowrap font-semibold" style={{ color: resultColor(e.result) }}>
                <ResultBadge result={e.result} className="mr-2 max-sm:hidden" />
                {e.own}:{e.enemy}
              </td>
              <td className="whitespace-nowrap">{e.kills}/{e.deaths}/{e.assists}</td>
              <td>{num(e.adr)}</td>
              <td className="max-sm:hidden">{num(e.hsPercent)}%</td>
              <td>
                <span className="flex items-center justify-end gap-3">
                  <Bar value={e.hltvRating / most} color={n > 1 && e.hltvRating === most ? "var(--accent-2)" : undefined} className="flex-1 max-sm:hidden" />
                  <b className="w-10 text-[15px] font-semibold">{num(e.hltvRating, 2)}</b>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Studio>
  );
}

export async function MapsTab({ entries, steamId, userId, locale }: TabProps) {
  const num = makeNum(locale);
  const rows = mapRows(entries);
  const marks = bestAndWorstMap(rows);
  const [matches, placeOf] = await Promise.all([loadPositions(userId, steamId), loadPlaceNames(userId, rows.map((r) => r.map))]);
  return (
    <Studio inset>
      <PanelGroup panels={["gracz.miejsca"]}>
        <PlacesPanel
          full
          steamId={steamId}
          dates={Object.fromEntries(entries.map((e) => [e.matchId, shortDay(e.date)]))}
          maps={rows.map((row) => placesOf({ row, marks, matches, steamId, placeOf, num }))}
        />
      </PanelGroup>
    </Studio>
  );
}

const CLASSES = [
  { key: "rifle", color: "var(--text-primary)" },
  { key: "awp", color: "var(--accent)" },
  { key: "smg", color: "var(--info)" },
  { key: "pistol", color: "var(--text-tertiary)" },
  { key: "other", color: "var(--surface-4)" },
] as const;
/** Fewer kills than this and a headshot share is luck. */
const HS_FROM = 5;

export async function WeaponsTab({ userId, steamId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const data = weaponStats(await loadKills(userId, steamId));
  if (data.length === 0) return <Empty t={t} />;
  const all = data.reduce((s, w) => s + w.kills, 0);
  const most = data[0].kills;
  const classes = CLASSES.map((c) => ({ ...c, n: data.filter((w) => (weaponClass(w.weapon) ?? "other") === c.key).reduce((s, w) => s + w.kills, 0) })).filter((c) => c.n > 0);
  const sharp = data.filter((w) => w.kills >= HS_FROM && w.headshots > 0).sort((a, b) => b.hsPercent - a.hsPercent)[0];
  return (
    <Studio inset>
      <FactLine>
        <Fact label={t("raport.gracz.mostKills")} value={<span className="font-display">{data[0].displayName}</span>} hint={`${most}/${all} · ${num((most / all) * 100)}%`} />
        {sharp && <Fact label={t("raport.gracz.mostHs")} value={<span className="font-display">{sharp.displayName}</span>} hint={`${num(sharp.hsPercent)}% · ${sharp.headshots}/${sharp.kills}`} />}
      </FactLine>
      <div className="border-b border-[var(--border)] px-3 py-4 sm:px-5">
        <div aria-hidden className="flex h-4 gap-0.5 overflow-hidden rounded-full">
          {classes.map((c) => <i key={c.key} style={{ flex: c.n, background: c.color }} />)}
        </div>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 pt-2.5 text-[13px] text-[var(--text-secondary)]">
          {classes.map((c) => (
            <li key={c.key} className="flex items-center gap-2">
              <i aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: c.color }} />
              {t(`raport.gracz.classes.${c.key}`)} <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{num((c.n / all) * 100)}%</span>
            </li>
          ))}
        </ul>
      </div>
      <table className={TABLE}>
        <thead>
          <tr>
            <th scope="col">{t("raport.gracz.weapon")}</th>
            <th scope="col" className="w-[45%] sm:w-[60%]">
              <span className="flex items-center justify-end gap-4">
                <span className="flex items-center gap-1.5"><i className="h-2 w-3 rounded-sm bg-[var(--text-primary)]" />HS</span>
                <span className="flex items-center gap-1.5"><i className="h-2 w-3 rounded-sm bg-[var(--text-disabled)]" />{t("raport.gracz.body")}</span>
              </span>
            </th>
            <th scope="col">{t("raport.gracz.kills")}</th>
            <th scope="col">HS</th>
          </tr>
        </thead>
        <tbody>
          {data.map((w) => (
            <tr key={w.weapon} className="h-11 hover:bg-[var(--surface-2)] md:h-10">
              <td className="whitespace-nowrap !font-sans font-semibold">{w.displayName}</td>
              <td>
                <span aria-hidden className="flex h-3 gap-0.5">
                  <i className="rounded-sm bg-[var(--text-primary)]" style={{ width: `${(w.headshots / most) * 100}%` }} />
                  <i className="rounded-sm bg-[var(--text-disabled)]" style={{ width: `${((w.kills - w.headshots) / most) * 100}%` }} />
                </span>
              </td>
              <td className="text-[15px] font-semibold">{w.kills}</td>
              <td className="whitespace-nowrap">
                {num(w.hsPercent)}% <span className={cn(small, "ml-1 inline-block w-9 max-sm:hidden")}>{w.headshots}/{w.kills}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Studio>
  );
}

export async function EconomyTab({ entries, userId, steamId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const [matches, buys] = await Promise.all([loadKills(userId, steamId), loadBuys(entries.map((e) => e.matchId))]);
  const { groups, antiEco, saves } = economyStats(matches, buys, steamId);
  if (BUY_GROUPS.every((g) => groups[g].rounds === 0)) return <Empty t={t} />;
  const pct = (a: number, b: number) => orDash(share(a, b), (v) => `${num(v)}%`);
  const most = Math.max(...BUY_GROUPS.map((g) => (groups[g].rounds ? groups[g].damage / groups[g].rounds : 0)));
  return (
    <Studio inset>
      <table className={cn(TABLE, "border-b border-[var(--border)]")}>
        <thead>
          <tr>
            <th scope="col">{t("raport.gracz.buy")}</th>
            <th scope="col">{t("raport.gracz.roundsCol")}</th>
            <th scope="col" className="w-[24%]">{t("raport.gracz.roundsWon")}</th>
            <th scope="col">K/D</th>
            <th scope="col" className="sm:w-[24%]">ADR</th>
            <th scope="col">HS</th>
          </tr>
        </thead>
        <tbody>
          {BUY_GROUPS.map((key) => {
            const g = groups[key];
            const adr = g.rounds ? g.damage / g.rounds : null;
            return (
              <tr key={key} className={cn("h-12", g.rounds === 0 && "opacity-50")}>
                <td className="!font-sans font-semibold">{t(`raport.gracz.buys.${key}`)}</td>
                <td className="text-[var(--text-secondary)]">{g.rounds}</td>
                <td>
                  <span className="flex items-center justify-end gap-3">
                    <Bar value={g.rounds ? g.won / g.rounds : 0} color="var(--accent-2)" className="flex-1 max-sm:hidden" />
                    <b className="text-[15px] font-semibold sm:w-11">{pct(g.won, g.rounds)}</b>
                  </span>
                </td>
                <td className="text-[15px] font-semibold">{orDash(ratio(g.kills, g.deaths), (v) => num(v, 2))}</td>
                <td>
                  <span className="flex items-center justify-end gap-3">
                    <Bar value={adr && most ? adr / most : 0} className="flex-1 max-sm:hidden" />
                    <b className="text-[15px] font-semibold sm:w-8">{orDash(adr, (v) => num(v))}</b>
                  </span>
                </td>
                <td className="text-[var(--text-secondary)]">{pct(g.headshots, g.kills)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <FactLine>
        <Fact label={t("raport.gracz.antiEco")} value={`${antiEco.won}/${antiEco.rounds}`} hint={antiEco.rounds ? pct(antiEco.won, antiEco.rounds) : undefined} />
        <Fact label={t("raport.gracz.goodSaves")} value={`${saves.paidOff}/${saves.count}`} info={t("raport.gracz.goodSavesHint")} />
        <Fact label={t("raport.gracz.savedValue")} value={saves.count ? `$${num(saves.equipment / saves.count)}` : "–"} />
      </FactLine>
    </Studio>
  );
}

const NADES = [
  { key: "FLASH", types: ["FLASH"], color: "var(--flash)" },
  { key: "SMOKE", types: ["SMOKE"], color: "var(--smoke)" },
  { key: "HE", types: ["HE"], color: "var(--he)" },
  { key: "MOLOTOV", types: ["MOLOTOV", "INCENDIARY"], color: "var(--molotov)" },
  { key: "DECOY", types: ["DECOY"], color: "var(--decoy)" },
] as const;

export async function UtilityTab({ entries, userId, steamId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const [thrown, stats] = await Promise.all([loadGrenades(userId, steamId), loadUtility(userId, steamId)]);
  if (thrown.length === 0) return <Empty t={t} />;
  const u = aggregateUtility(stats);
  const rounds = entries.reduce((s, e) => s + e.rounds, 0);
  const rows = NADES.flatMap(({ key, types, color }) => {
    const of = thrown.filter((g) => (types as readonly string[]).includes(g.grenadeType));
    const n = of.reduce((s, g) => s + g._count._all, 0);
    if (n === 0) return [];
    const [damage, blinded] = [of.reduce((s, g) => s + (g._sum.damageDealt ?? 0), 0), of.reduce((s, g) => s + (g._sum.playersFlashed ?? 0), 0)];
    const effects: Array<[label: string, value: string]> =
      key === "FLASH"
        ? [
            [t("raport.gracz.blinded"), num(blinded / n, 2)],
            ...(u?.flashes ? ([[t("raport.gracz.teamBlinded"), `${u.teamFlashes}/${u.flashes}`]] as Array<[string, string]>) : []),
          ]
        : key === "HE" || key === "MOLOTOV"
          ? [[t("raport.gracz.perNade"), `${num(damage / n)} HP`], [t("raport.gracz.damageAll"), `${num(damage)} HP`]]
          : [];
    return [{ key, color, n, effects }];
  });
  const most = Math.max(...rows.map((r) => r.n));
  const all = rows.reduce((s, r) => s + r.n, 0);
  return (
    <Studio inset>
      <FactLine>
        <Fact label={t("raport.gracz.perRound")} value={rounds ? num(all / rounds, 1) : "–"} hint={`${all}/${rounds}`} />
        {u?.inventoryData && (
          <>
            <Fact label={t("raport.gracz.diedHolding")} value={`${u.deathsWithUtility}/${u.deaths}`} hint={orDash(share(u.deathsWithUtility, u.deaths), (v) => `${num(v)}%`)} />
            <Fact label={t("raport.gracz.unusedValue")} value={`$${num(u.unusedUtilityValue)}`} />
          </>
        )}
      </FactLine>
      <ul className="divide-y divide-[var(--border)]">
        {rows.map((r) => (
          <li key={r.key} className="grid grid-cols-[84px_minmax(0,1fr)_44px] items-center gap-x-3 px-3 py-3 sm:min-h-16 sm:grid-cols-[110px_minmax(0,1fr)_52px_minmax(0,1.1fr)] sm:gap-x-5 sm:px-5">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <i aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: r.color }} />
              {t(`raport.gracz.nades.${r.key}`)}
            </span>
            <Bar value={r.n / most} color={r.color} className="h-2.5" />
            <b className="text-right font-mono text-xl font-semibold tabular-nums">{r.n}</b>
            <dl className="flex gap-x-6 max-sm:col-span-3 max-sm:pt-1.5 sm:justify-end">
              {r.effects.map(([label, value]) => (
                <div key={label} className="sm:text-right">
                  <dt className="text-xs text-[var(--text-tertiary)]">{label}</dt>
                  <dd className="font-mono text-[15px] font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </Studio>
  );
}

export async function ClutchTab({ userId, steamId, t }: TabProps) {
  const matches = await loadKills(userId, steamId);
  const clutch = clutchStats(matches, steamId);
  const multi = multiKills(matches).sort((a, b) => b.count - a.count);
  if (clutch.attempted === 0 && multi.length === 0) return <Empty t={t} />;
  const kills = (n: number) => multi.filter((r) => (n === 5 ? r.count >= 5 : r.count === n)).length;
  const row = "flex min-h-12 items-center gap-3 border-t border-[var(--border)] px-3 text-sm sm:px-5";
  const where = (r: { matchId: string; map: string; date: Date; roundNumber: number }) => (
    <Link href={`/matches/${r.matchId}`} className="min-w-0 flex-1 truncate hover:underline">
      <span className="font-mono font-semibold tabular-nums">R{r.roundNumber}</span> <span className="ml-1">{mapDisplayName(r.map)}</span>{" "}
      <span className="ml-1 font-mono text-xs tabular-nums text-[var(--text-tertiary)] max-sm:hidden">{shortDay(r.date)}</span>
    </Link>
  );
  return (
    <Studio inset>
      <StudioColumns
        left={{
          panels: ["gracz.clutche"],
          content: (
            <Panel id="gracz.clutche" title={t("raport.gracz.clutches")} summary={`${clutch.won}/${clutch.attempted}`} className="grow-0">
              <div className="flex items-end gap-4 px-3 py-4 sm:px-5">
                <b className="font-mono text-4xl font-semibold leading-none tabular-nums">{clutch.won}/{clutch.attempted}</b>
                <ul className="grid flex-1 grid-cols-5 text-center">
                  {([1, 2, 3, 4, 5] as const).map((size) => {
                    const { won, attempted } = clutch.bySize[size];
                    return (
                      <li key={size} className={cn(!attempted && "opacity-50")}>
                        <span className="block text-xs text-[var(--text-tertiary)]">1v{size}</span>
                        <span className="font-mono text-[15px] font-semibold tabular-nums">{attempted ? `${won}/${attempted}` : "–"}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <ul>
                {clutch.rounds.map((r) => (
                  <li key={`${r.matchId}-${r.roundNumber}`} className={row}>
                    <span className={cn("w-9 shrink-0 font-mono font-bold", r.won ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]")}>1v{r.size}</span>
                    {where(r)}
                    <span className={cn("text-[13px]", r.won ? "font-semibold text-[var(--accent-2)]" : "text-[var(--text-tertiary)]")}>{t(r.won ? "raport.gracz.clutchWon" : "raport.gracz.clutchLost")}</span>
                    <ReplayLink size="icon" className={QUIET} target={{ matchId: r.matchId, round: r.roundNumber, player: steamId }} />
                  </li>
                ))}
              </ul>
            </Panel>
          ),
        }}
        right={{
          panels: ["gracz.multi"],
          content: (
            <Panel id="gracz.multi" title={t("raport.gracz.multiKills")} summary={String(multi.length)}>
              <ul className="grid grid-cols-3 px-3 py-4 sm:px-5">
                {([3, 4, 5] as const).map((n) => (
                  <li key={n} className={cn("flex items-baseline gap-2.5", !kills(n) && "opacity-50")}>
                    <b className="font-mono text-4xl font-semibold leading-none tabular-nums">{kills(n)}</b>
                    <span className="text-sm text-[var(--text-secondary)]">{n === 5 ? "Ace" : `${n}K`}</span>
                  </li>
                ))}
              </ul>
              <ul>
                {multi.map((r) => (
                  <li key={`${r.matchId}-${r.roundNumber}`} className={row}>
                    <Badge variant={r.count >= 5 ? "lime" : "neutral"} className="w-9 shrink-0 justify-center">{r.count >= 5 ? "ACE" : `${r.count}K`}</Badge>
                    {where(r)}
                    <span className="min-w-0 max-w-[40%] truncate text-right text-[13px] text-[var(--text-secondary)]">
                      {[...new Set(r.weapons)].map(weaponName).join(", ")}
                      <span className="ml-2 font-mono text-xs text-[var(--text-tertiary)]">HS {r.headshots}/{r.count}</span>
                    </span>
                    <ReplayLink size="icon" className={QUIET} target={{ matchId: r.matchId, round: r.roundNumber, tick: r.tick, player: steamId }} />
                  </li>
                ))}
              </ul>
            </Panel>
          ),
        }}
      />
    </Studio>
  );
}

/** Matches whose timing is averaged. */
const STYLE_MATCHES = 10;

export async function StyleTab({ entries, userId, steamId, t, locale }: TabProps) {
  const num = makeNum(locale);
  const [kills, profiles] = await Promise.all([loadKills(userId, steamId), loadProfiles(entries.slice(0, STYLE_MATCHES).map((e) => e.matchId), steamId)]);
  const s = styleStats(kills, steamId);
  if (s.kills + s.deaths === 0) return <Empty t={t} />;
  const sides = { CT: sideStyle(profiles, "CT"), T: sideStyle(profiles, "T") };
  const seconds = (v: number | null) => orDash(v, (x) => `${num(x)} s`);
  const rows: Array<[label: string, of: (p: SideStyle) => string, scale: (p: SideStyle) => number | null]> = [
    [t("roles.profile.firstContact"), (p) => orDash(p.firstContact, (v) => `${num(v * 100)}%`), (p) => p.firstContact],
    [t("roles.profile.contactTime"), (p) => seconds(p.contactTimeS), (p) => p.contactTimeS],
    [t("roles.profile.deathTime"), (p) => seconds(p.deathTimeS), (p) => p.deathTimeS],
    [t("roles.profile.teamDistance"), (p) => orDash(p.teamDistance, (v) => `${num(v * METERS_PER_UNIT)} m`), (p) => p.teamDistance],
  ];
  const zones = (p: SideStyle | null) => p?.zones && (["A", "mid", "B"] as const).map((z) => ({ z, n: p.zones![z] }));
  const line = (label: string, n: number, of: number, digits = 0) => (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-t border-[var(--border)] px-3 py-3 first:border-t-0 sm:px-5">
      <dt className="text-sm">{label}</dt>
      <dd className="font-mono text-[17px] font-semibold tabular-nums">
        <span className={cn(small, "mr-2")}>{n}/{of}</span>
        {orDash(share(n, of), (v) => `${num(v, digits)}%`)}
      </dd>
      <Bar value={of ? n / of : 0} className="col-span-2" />
    </div>
  );
  const tempo = (
    <Panel id="gracz.tempo" title={t("raport.gracz.tempo")} summary={`${t("roles.profile.contactTime")} ${seconds((sides.T ?? sides.CT)?.contactTimeS ?? null)}`} className="grow-0">
      <div className="grid grid-cols-[1fr_auto_1fr] gap-x-3 px-3 pb-2 pt-3 text-[13px] font-bold sm:px-5">
        <span className="font-mono text-[var(--ct-blue)]">CT</span>
        <span />
        <span className="text-right font-mono text-[var(--t-gold)]">T</span>
      </div>
      <dl className="px-3 pb-3 sm:px-5">
        {rows.map(([label, value, scale]) => {
          const [a, b] = [sides.CT ? scale(sides.CT) ?? 0 : 0, sides.T ? scale(sides.T) ?? 0 : 0];
          const most = Math.max(a, b) || 1;
          return (
            <div key={label} className="grid grid-cols-[1fr_auto_1fr] items-baseline gap-x-3 py-2">
              <dd className="font-mono text-[17px] font-semibold tabular-nums">{sides.CT ? value(sides.CT) : "–"}</dd>
              <dt className="text-[13px] text-[var(--text-secondary)]">{label}</dt>
              <dd className="text-right font-mono text-[17px] font-semibold tabular-nums">{sides.T ? value(sides.T) : "–"}</dd>
              <div aria-hidden className="col-span-3 mt-1 grid h-2.5 grid-cols-2 gap-[3px]">
                <span className="flex justify-end"><i className="rounded-l-full bg-[var(--ct-blue)]" style={{ width: `${(a / most) * 100}%` }} /></span>
                <span className="flex"><i className="rounded-r-full bg-[var(--t-gold)]" style={{ width: `${(b / most) * 100}%` }} /></span>
              </div>
            </div>
          );
        })}
      </dl>
      {(zones(sides.CT) || zones(sides.T)) && (
        <div className="space-y-2 border-t border-[var(--border)] px-3 py-3 sm:px-5">
          <p className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">{t("raport.gracz.zones")}</p>
          {(["CT", "T"] as const).map((side) => {
            const own = zones(sides[side])?.filter((z) => z.n > 0);
            if (!own) return null;
            return (
              <div key={side} className="flex items-center gap-3">
                <span className={cn("w-6 font-mono text-[13px] font-bold", side === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]")}>{side}</span>
                <span className="flex h-7 min-w-0 flex-1 gap-0.5 overflow-hidden rounded-md">
                  {own.map(({ z, n }) => (
                    <span key={z} className={cn("grid min-w-8 place-items-center font-mono text-xs font-semibold tabular-nums", side === "CT" ? "bg-[var(--ct-blue-muted)]" : "bg-[var(--t-gold-muted)]")} style={{ flex: n }}>
                      {z === "mid" ? "Mid" : z} {n}
                    </span>
                  ))}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
  const kinds = (
    <>
      <Panel id="gracz.trade" title={t("raport.gracz.trades")} summary={`${s.tradeKills}/${s.kills}`} className="grow-0">
        <dl>
          {line(t("raport.gracz.tradeKills"), s.tradeKills, s.kills)}
          {line(t("raport.gracz.tradedDeaths"), s.tradedDeaths, s.deaths)}
          <div className="flex min-h-12 items-center justify-between gap-4 border-t border-[var(--border)] px-3 sm:px-5">
            <dt className="flex items-center gap-2 text-sm">
              {t("raport.gracz.pace")}
              <InfoPopover label={t("raport.gracz.pace")}>{t("raport.gracz.paceHint")}</InfoPopover>
            </dt>
            <dd className="font-mono text-[17px] font-semibold tabular-nums">{orDash(s.paceS, (v) => `${num(v, 1)} s`)}</dd>
          </div>
        </dl>
      </Panel>
      <Panel id="gracz.nietypowe" title={t("raport.gracz.specialKills")} summary={String(s.wallbangs + s.throughSmoke + s.noScopes)}>
        <FactLine>
          {([["wallbang", s.wallbangs], ["throughSmoke", s.throughSmoke], ["noScope", s.noScopes]] as const).map(([key, n]) => (
            <Fact key={key} label={t(`raport.gracz.${key}`)} value={n} hint={orDash(share(n, s.kills), (v) => `${num(v, 1)}%`)} />
          ))}
        </FactLine>
      </Panel>
    </>
  );
  return (
    <Studio inset>
      {sides.CT || sides.T ? (
        <StudioColumns left={{ panels: ["gracz.tempo"], content: tempo }} right={{ panels: ["gracz.trade", "gracz.nietypowe"], content: kinds }} />
      ) : (
        <PanelGroup panels={["gracz.trade", "gracz.nietypowe"]}>{kinds}</PanelGroup>
      )}
    </Studio>
  );
}
