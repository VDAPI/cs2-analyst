import { Fragment } from "react";
import Link from "next/link";
import { ListVideo } from "lucide-react";
import { buttonVariants, InfoPopover, LinkTabs, Pager } from "@/components/ui";
import { Panel } from "@/components/studio";
import { getMapPlaces } from "@/lib/analysis/persist-utility";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { pluralForm } from "@/lib/i18n/translate";
import type { AntiStratReport } from "@/lib/team/antistrat";
import { afterOpening, aimsOf, BUY_FILTERS, buildView, duelPlayers, filterRounds, LAST_OPTIONS, MAP_VIEWS, mapHref, NADE_FILTERS, parseMapQuery, peopleTable, type BuyFilter, type MapQuery, type MapView, type RawQuery } from "@/lib/team/map-view";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { siteCallouts } from "@/lib/team/play-map";
import type { PlayMapCallout } from "../play-map";
import { Explorer } from "./explorer";
import { AimBar } from "./aim-bar";
import { DuelTable } from "./duel-table";
import { FilterChips, FilterSelect, FilterTabs, type FilterChip, type FilterOption } from "./filters";
import { PeopleTable } from "./people-table";

const VIEW_KEY: Record<MapView, MessageKey> = { setups: "teamMap.viewSetups", plays: "teamMap.viewPlays", utility: "teamMap.viewUtility", duels: "teamMap.viewDuels", rounds: "teamMap.viewRounds" };
const RIVAL_TITLE: Record<MapView, MessageKey> = { setups: "teamMap.setupsRival", plays: "teamMap.playsRival", utility: "teamMap.utilityRival", duels: "teamMap.duelsRival", rounds: "teamMap.viewRounds" };
const OWN_TITLE: Record<MapView, MessageKey> = { setups: "teamMap.setupsOwn", plays: "teamMap.playsOwn", utility: "teamMap.utilityOwn", duels: "teamMap.duelsOwn", rounds: "teamMap.viewRounds" };
const INFO_KEY: Partial<Record<MapView, MessageKey>> = { setups: "teamMap.infoSetups", plays: "teamMap.infoPlays", utility: "teamMap.infoUtility", duels: "teamMap.infoDuels" };
const EMPTY_KEY: Record<MapView, MessageKey> = { setups: "teamMap.emptySetups", plays: "teamMap.emptyPlays", utility: "teamMap.emptyUtility", duels: "teamMap.emptyDuels", rounds: "teamMap.emptyRounds" };
const BUY_KEY: Record<BuyFilter, MessageKey> = { pistol: "teamMap.buyPistol", afterWin: "teamMap.buyAfterWin", afterLoss: "teamMap.buyAfterLoss", eco: "teamMap.buyEco", force: "teamMap.buyForce", full: "teamMap.buyFull" };
const NADE_KEY = { SMOKE: "antistrat.utilSmoke", MOLOTOV: "antistrat.utilMolotov", FLASH: "antistrat.utilFlash", HE: "antistrat.utilHe" } as const;

/** Filters a view adds to side, buy and demos; switching views drops them. */
const OWN_FILTERS = ["type", "player", "first", "awp", "result", "why", "bomb", "play", "page"] as const;

async function siteLabels(map: string): Promise<PlayMapCallout[]> {
  return siteCallouts(map, (await getMapPlaces(prisma, map)).sites);
}

/**
 * One team on one map, five views of the same demos: CT setups, T plays,
 * grenades, duels, every round. For a rival, for the team itself and for the
 * public page of a shared team; the caller has checked access. Expects
 * the map's lanes to be loaded (`get…MapReport` does it).
 */
export async function MapAnalysis({
  report,
  map,
  maps,
  path,
  raw,
  whose,
  teamId,
  shared,
  opponents,
}: {
  report: AntiStratReport;
  map: string;
  /** The team's maps: a phone picks one next to the filters instead of in the header. */
  maps: Array<{ map: string; matches: number }>;
  /** Address of the screen without a query. */
  path: string;
  raw: RawQuery;
  whose: "rival" | "own";
  /** Boards go to this team. */
  teamId?: string;
  /** Public page: no replay and no boards. */
  shared?: boolean;
  opponents?: ReadonlyMap<string, string>;
}) {
  const { t, locale } = await getT();
  const q = parseMapQuery(raw);
  const { rounds, buys, all } = filterRounds(report, q);
  const view = buildView({ report, t, opponents }, rounds, q);

  const href = (change: Partial<Record<keyof MapQuery, string | number | null>>) => {
    const next: Record<string, string | number | boolean | null | undefined> = {
      map,
      view: q.view,
      side: q.view === "setups" || q.view === "plays" ? null : q.side,
      buy: q.buy,
      last: q.last,
      type: q.type,
      player: q.player,
      first: q.first ? 1 : null,
      awp: q.awp ? 1 : null,
      result: q.result,
      why: q.why,
      bomb: q.bomb,
      play: q.play,
      ...change,
    };
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v != null && v !== "") params.set(k, String(v));
    return `${path}?${params}`;
  };
  // A side somebody picked goes along; the ones that a view opens with do not.
  const picked = q.view !== "setups" && q.view !== "plays" && raw.side === q.side ? q.side : null;
  const viewHref = (v: MapView) => href({ ...Object.fromEntries(OWN_FILTERS.map((k) => [k, null])), side: v === "setups" || v === "plays" ? null : picked, view: v });
  const options = <T extends string | number>(key: keyof MapQuery, any: string, values: Array<{ value: T; label: string }>): FilterOption[] => [
    { label: any, href: href({ [key]: null }), active: q[key] == null },
    ...values.map((v) => ({ label: v.label, href: href({ [key]: v.value }), active: q[key] === v.value })),
  ];

  const sides: FilterOption[] = [
    ...(q.view === "rounds" ? [{ label: t("teamMap.bothSides"), href: href({ side: null, play: null }), active: q.side == null }] : []),
    ...(["CT", "T"] as const).map((s) => ({ label: s, href: href({ side: s, play: null, player: null }), active: q.side === s, tone: s })),
  ];
  const lasts = LAST_OPTIONS.filter((n) => n < report.matches.length);
  const filtered = !!(q.buy || q.last || q.type || q.player || q.first || q.awp || q.result || q.why || q.bomb || q.play);

  const players = q.view === "duels" ? duelPlayers(report, rounds) : [];
  const resultTabs = ({ won, lost }: NonNullable<typeof view.results>): FilterOption[] => [
    { n: won + lost, label: t("teamMap.resultEvery"), href: href({ result: null, why: null }), active: !q.result && !q.why },
    { n: won, label: t("teamMap.resultWon"), href: href({ result: q.result === "won" ? null : "won", why: null }), active: q.result === "won" },
    { n: lost, label: t("teamMap.resultLost"), href: href({ result: q.result === "lost" ? null : "lost", why: null }), active: q.result === "lost" || !!q.why },
  ];
  const whyChips = ({ whys }: NonNullable<typeof view.results>): FilterChip[] => whys.map((w) => ({ n: w.n, label: w.label, href: href({ why: q.why === w.value ? null : w.value, result: null }), active: q.why === w.value }));
  const own =
    q.view === "utility" ? (
      <FilterTabs key="type" label={t("teamMap.type")} options={options("type", t("teamMap.typeAll"), NADE_FILTERS.map((v) => ({ value: v, label: t(NADE_KEY[v]) })))} />
    ) : q.view === "duels" ? (
      <FilterTabs
        key="duels"
        label={t("teamMap.viewDuels")}
        options={[
          { label: t("teamMap.typeAll"), href: href({ first: null, awp: null }), active: !q.first && !q.awp },
          { label: t("teamMap.firstOnly"), href: href({ first: 1, awp: null }), active: q.first },
          { label: t("teamMap.awpOnly"), href: href({ first: null, awp: 1 }), active: q.awp },
        ]}
      />
    ) : q.view === "rounds" ? (
      <Fragment key="rounds">
        {view.results && <FilterTabs label={t("teamMap.results")} options={resultTabs(view.results)} />}
        <FilterSelect
          className="min-w-24 flex-1"
          label={`${t("teamMap.bomb")}, ${t("teamMap.play")}`}
          options={[
            { label: t("teamMap.roundAny"), href: href({ bomb: null, play: null }), active: !q.bomb && !q.play },
            ...([["A", "teamMap.bombA"], ["B", "teamMap.bombB"], ["none", "teamMap.bombNone"]] as const).map(([value, key]) => ({ label: t(key), href: href({ bomb: value, play: null }), active: q.bomb === value && !q.play })),
            ...(q.side === "CT" ? [] : view.plays.map((p) => ({ label: `${p.label} (${p.n})`, href: href({ play: p.value, bomb: null }), active: q.play === p.value }))),
          ]}
        />
        {view.results && view.results.whys.length > 0 && <FilterChips label={t("teamMap.whyLost")} options={whyChips(view.results)} />}
      </Fragment>
    ) : null;

  const items = view.data.groups.flatMap((g) => g.items);
  const watchText = (n: number) => t(`teamMap.watch_${pluralForm(locale, n)}`, { n });
  const side = q.view === "plays" ? "T" : "CT";
  // With one site picked: where they stand when they go there.
  const stood = q.view === "plays" && q.bomb ? rounds.filter((r) => (r.aim ?? "none") === q.bomb) : rounds;
  const people = q.view === "setups" || q.view === "plays" ? peopleTable(report, stood, side, t("teamMap.other")) : null;
  // Nothing filtered: the rounds worth watching are the lost ones.
  const watch =
    filtered && view.playlist
      ? { href: view.playlist, label: watchText(view.watch) }
      : !filtered && view.lost
        ? { href: view.lost.playlist, label: t(`teamMap.watchLost_${pluralForm(locale, view.lost.n)}`, { n: view.lost.n }) }
        : null;
  const infoKey = INFO_KEY[q.view];
  const titles = whose === "own" ? OWN_TITLE : RIVAL_TITLE;

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 border-b border-[var(--border)] pr-3 sm:pr-5">
        <LinkTabs label={t("teamMap.views")} className="-mb-px border-b-0 px-1.5 max-sm:gap-0 max-sm:[&>a]:px-2 max-sm:[&>a]:text-[13px] sm:px-3.5" items={MAP_VIEWS.map((v) => ({ href: viewHref(v), label: t(VIEW_KEY[v]), active: v === q.view }))} />
        <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2 py-1.5 pl-3 max-sm:ml-0 max-sm:w-full">
          {filtered && (
            <Link href={href({ ...Object.fromEntries(OWN_FILTERS.map((k) => [k, null])), buy: null, last: null })} scroll={false} className="rounded px-1 text-sm max-sm:order-last text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none">
              {t("teamMap.clear")}
            </Link>
          )}
          {q.view !== "setups" && q.view !== "plays" && <FilterTabs label={t("teamMap.side")} options={sides} />}
          <FilterSelect className="max-sm:grow max-sm:basis-24" label={t("teamMap.buy")} options={options("buy", `${t("teamMap.buyAll")} (${all})`, BUY_FILTERS.filter((b) => buys[b] > 0 || q.buy === b).map((b) => ({ value: b, label: `${t(BUY_KEY[b])} (${buys[b]})` })))} />
          <FilterSelect className="sm:hidden" quiet label={t("teamMap.mapsLabel")} options={maps.map((m) => ({ label: `${mapDisplayName(m.map)} (${m.matches})`, href: mapHref(path, m.map, raw), active: m.map === map }))} />
          {lasts.length > 0 && <FilterSelect label={t("teamMap.demos")} options={options("last", `${t("teamMap.demosAll")} (${report.matches.length})`, lasts.map((n) => ({ value: n, label: t("teamMap.demosLast", { n }) })))} />}
        </div>
      </div>
      <Explorer
        key={href({ page: q.page })}
        view={q.view}
        map={map}
        mapName={mapDisplayName(map)}
        data={view.data}
        title={t(titles[q.view])}
        info={infoKey && t(infoKey)}
        empty={t(filtered ? "teamMap.emptyFiltered" : EMPTY_KEY[q.view])}
        callouts={await siteLabels(map)}
        watch={Object.fromEntries([...new Set(items.map((i) => i.total))].map((n) => [n, watchText(n)]))}
        shared={shared}
        own={whose === "own"}
        teamId={teamId}
        filters={own}
        lead={q.view === "plays" && rounds.length > 0 ? <AimBar key="aims" aims={aimsOf(rounds)} open={q.bomb} href={(site) => href({ bomb: site })} /> : undefined}
        above={
          players.length > 0
            ? {
                id: "teammap.who",
                title: t("teamMap.who"),
                content: <DuelTable key="who" players={players} side={q.side ?? "CT"} open={q.player} note={q.player ? null : afterOpening(t, rounds)} href={(player) => href({ player })} />,
              }
            : undefined
        }
        below={
          people && people.rows.length > 0
            ? {
                id: "teammap.people",
                content: (
                  <Panel key="people" id="teammap.people" className="order-4" title={t(side === "CT" ? "teamMap.people" : "teamMap.peopleDefault")} actions={<InfoPopover label={t("teamMap.infoLabel")} className="ml-auto">{t("teamMap.infoPeople")}</InfoPopover>}>
                    <PeopleTable table={people} side={side} playerLabel={t("teamMap.colPlayer")} other={t("teamMap.other")} />
                  </Panel>
                ),
              }
            : undefined
        }
        action={
          watch && !shared ? (
            <Link key="watch" href={watch.href} className={cn(buttonVariants({ variant: "cta", size: "sm" }), "pointer-coarse:h-11")}>
              <ListVideo aria-hidden className="h-4 w-4" />
              {watch.label}
            </Link>
          ) : undefined
        }
        footer={
          view.pages > 1 ? (
            <div key="pages" className="p-3">
              <Pager page={Math.min(q.page, view.pages)} pages={view.pages} href={(n) => href({ page: n })} />
            </div>
          ) : undefined
        }
      />
    </>
  );
}
