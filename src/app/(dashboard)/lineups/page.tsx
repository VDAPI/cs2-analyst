import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { LineupsView, type ListSection, type Picker } from "@/components/lineups/lineups-view";
import type { DetailContext } from "@/components/lineups/lineup-detail";
import type { LineupItem, Px } from "@/components/lineups/types";
import { canTrain, LINEUP_MIN_MATCHES, LINEUP_MIN_SAMPLES } from "@/lib/analysis/lineups";
import { computeAndPersistUtility } from "@/lib/analysis/persist-utility";
import { findingCopy } from "@/lib/coach/copy";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { loadSeenMatches, loadSeenThrows, loadWays, type SeenMatch } from "@/lib/lineups/load";
import { lineupPlaces } from "@/lib/lineups/names";
import { catchUpLineups, loadLineupBase, loadMastered } from "@/lib/lineups/persist";
import { matchLineups, teamSet } from "@/lib/lineups/view";
import { radarCrop } from "@/lib/studio/radar-crop";
import { getTeamContext, type TeamContext } from "@/lib/team/load";
import { canManageContent } from "@/lib/team/roster";
import { cfgFileName, execName, MAX_CFG_LINEUPS } from "@/lib/training/cfg";
import type { LineupPick } from "@/lib/training/lineup-trainer";
import { findingPractice } from "@/lib/training/persist";
import { formatShortDate } from "@/lib/utils/formatters";
import { MAP_CONFIGS, radarConfigFor } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { baseItem, chooseSide, mixedItem, toPx, wayItem, type ItemContext, type SideChoice } from "./data";

/**
 * /lineups — grenades worth repeating. "Z meczów": what our players threw the
 * same way in one match (or all of them), whether it worked and who can do it.
 * "Zestaw": the lineups the team keeps, and who has learned them. "Baza":
 * lineups repeated across every analysed match, without names (S11, S22).
 * `?finding=` (report, replay) shows the lineups to practise after a mistake.
 */

interface Props {
  searchParams: Promise<{ map?: string; tab?: string; match?: string; who?: string; team?: string; show?: string; finding?: string }>;
}

type Tab = "matches" | "set" | "base";
type Show = "all" | "todo" | "mastered";
const SHOW_KEY: Record<Show, MessageKey> = { all: "lineups.showAll", todo: "lineups.showTodo", mastered: "lineups.showMastered" };
const REASON_KEY: Record<LineupPick["reason"], MessageKey> = {
  target: "lineups.practiceTarget",
  same_spot: "lineups.practiceSame",
  nearby: "lineups.practiceNearby",
};
/** Matches from before the utility analysis computed per page view, at most. */
const BACKFILL_PER_VIEW = 6;
const MAX_BASE = 60;

export default async function LineupsPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const { t, locale } = await getT();
  const params = await searchParams;

  const practice = params.finding ? await findingPractice(prisma, userId, params.finding) : null;
  const memberships = await prisma.teamMember.findMany({ where: { userId }, orderBy: { joinedAt: "asc" }, select: { team: { select: { id: true, name: true } } } });
  const teamId = (memberships.find((m) => m.team.id === params.team) ?? memberships[0])?.team.id;
  const team = teamId ? await getTeamContext(prisma, userId, teamId) : null;

  const allMaps = Object.keys(MAP_CONFIGS);
  const played = await prisma.match.groupBy({
    by: ["map"],
    where: { upload: { kind: "PLAYER", userId, deletedAt: null }, map: { in: allMaps } },
    _count: { map: true },
    orderBy: { _count: { map: "desc" } },
  });
  const maps = [...played.map((p) => p.map), ...allMaps.filter((m) => !played.some((p) => p.map === m))];
  const map = practice?.map ?? (params.map && MAP_CONFIGS[params.map] ? params.map : maps[0]);
  const tab: Tab = params.tab === "set" || params.tab === "base" ? params.tab : params.show || params.finding ? "base" : "matches";
  const show: Show = params.show === "todo" || params.show === "mastered" ? params.show : "all";

  const href = (next: Record<string, string | null | undefined>) => {
    const now: Record<string, string | null | undefined> = { map, tab: tab === "matches" ? null : tab, team: params.team, ...next };
    const q = new URLSearchParams(Object.entries(now).filter((e): e is [string, string] => !!e[1]));
    return `/lineups?${q}`;
  };

  const config = radarConfigFor(map);
  const mapPicker: Picker = {
    label: t("lineups.map"),
    value: map,
    options: maps.map((m) => ({ value: m, label: mapDisplayName(m), href: href({ map: m }) })),
  };
  const editTeamId = team && canManageContent(team.role) ? team.team.id : null;
  const tabCount = (label: string, n: number) => (
    <>
      {label}
      {n > 0 && <span className="font-mono text-[13px] text-[var(--text-tertiary)]">{n}</span>}
    </>
  );
  const screen = {
    title: t("lineups.title"),
    map: mapPicker,
    config,
    crop: radarCrop(map),
    mapLabel: t("lineups.radarLabel", { map: mapDisplayName(map) }),
    choicesLabel: t("lineups.whose"),
  };

  let data: Loaded;
  try {
    data = await load();
  } catch (error) {
    // Grenades never take the page down with them.
    console.error(`[lineups] page failed map=${map}:`, error);
    return (
      <LineupsView
        {...screen}
        tabs={tabs(0)}
        pickers={[]}
        choices={[]}
        sections={[]}
        pairs={[]}
        mark={null}
        ctx={{ map, config, editTeamId: null, dates: {} }}
        back={null}
        empty={{ title: t("lineups.failedTitle"), text: t("lineups.failedText"), href: href({}), cta: t("lineups.retry") }}
        cfg={null}
      />
    );
  }

  const ctx: DetailContext = { map, config, editTeamId, dates: data.dates };
  // One spot is not enough for a run-up: those stay out of the config.
  const trainable = data.sections.flatMap((s) => s.items).filter((i) => i.setpos);
  const cfgFile = cfgFileName("lineups", map);
  const cfgKeys = trainable.slice(0, MAX_CFG_LINEUPS).map((i) => i.key);
  return (
    <LineupsView
      key={[map, tab, params.match, params.who, params.finding, params.show, teamId].join("|")}
      {...screen}
      tabs={tabs(data.setSize)}
      pickers={data.pickers}
      choices={data.choices}
      sections={data.sections}
      pairs={data.pairs}
      roster={data.roster}
      mark={data.mark}
      ctx={ctx}
      back={data.back}
      empty={data.empty}
      cfg={
        cfgKeys.length > 0
          ? {
              href: `/api/training/cfg?${new URLSearchParams({ kind: "lineups", map, keys: cfgKeys.join(",") })}`,
              file: cfgFile,
              exec: execName(cfgFile),
              shown: cfgKeys.length,
              total: trainable.length,
            }
          : null
      }
    />
  );

  function tabs(setSize: number) {
    return [
      { href: href({ tab: null }), label: t("lineups.tabMatches"), active: tab === "matches" },
      { href: href({ tab: "set" }), label: tabCount(t("lineups.tabSet"), setSize), active: tab === "set" },
      { href: href({ tab: "base" }), label: t("lineups.tabBase"), active: tab === "base" },
    ];
  }

  async function load(): Promise<Loaded> {
    const placeOf = await lineupPlaces(prisma, userId, map, teamId);
    const set = teamId ? await prisma.teamLineup.findMany({ where: { teamId, group: { map } }, orderBy: { createdAt: "asc" }, select: { groupId: true } }) : [];
    const inSet = new Set(set.map((s) => s.groupId));
    const common = { setSize: set.length, pickers: [], choices: [], pairs: [], dates: {}, mark: null, back: null };

    if (tab === "base") {
      const base = await loadLineupBase(prisma, map, placeOf);
      const itemCtx: ItemContext = { config, names: new Map(), mastered: await loadMastered(prisma, userId, map), inSet };
      if (practice) {
        // The finding's picks with this screen's names.
        const named = new Map(base.map((l) => [l.key, l]));
        const items = practice.picks.map((p) => baseItem(named.get(p.lineup.key) ?? p.lineup, itemCtx, t(REASON_KEY[p.reason], { off: p.offBy })));
        const copy = findingCopy(practice.type, locale);
        return {
          ...common,
          sections: items.length > 0 ? [{ id: "lineups.practice", title: t("lineups.practiceTitle"), items, info: copy.drill }] : [],
          mark: practice.thrown ? toPx(config, practice.thrown.land) : null,
          back: { href: `/report/${practice.matchId}?player=${practice.steamId}`, label: `${copy.label} · R${practice.roundNumber}` },
          empty: { title: t("lineups.practiceTitle"), text: t(practice.thrown ? "lineups.practiceNone" : "lineups.practiceNoThrow"), href: href({ tab: "base", finding: null }), cta: t("lineups.tabBase") },
        };
      }
      const shown = base.filter((l) => l.type !== "DECOY" && canTrain(l) && (show === "all" || (show === "mastered") === itemCtx.mastered.has(l.key)));
      const done = base.filter((l) => l.type !== "DECOY" && canTrain(l) && itemCtx.mastered.has(l.key)).length;
      return {
        ...common,
        choices: base.length > 0 ? (Object.keys(SHOW_KEY) as Show[]).map((s) => ({ href: href({ tab: "base", show: s === "all" ? null : s }), label: t(SHOW_KEY[s]), active: s === show })) : [],
        sections: shown.length > 0 ? [{ id: "lineups.base", title: t("lineups.tabBase"), items: shown.slice(0, MAX_BASE).map((l) => baseItem(l, itemCtx)), summary: `${done}/${shown.length}`, info: t("lineups.baseInfo", { samples: LINEUP_MIN_SAMPLES, matches: LINEUP_MIN_MATCHES }) }] : [],
        empty: params.finding
          ? { title: t("lineups.practiceTitle"), text: t("lineups.practiceNotFound"), href: href({ tab: "base", finding: null }), cta: t("lineups.tabBase") }
          : base.length > 0
            ? { title: t(SHOW_KEY[show]), text: t("lineups.emptyFiltered") }
            : { title: t("lineups.emptyTitle"), text: t("lineups.emptyText", { samples: LINEUP_MIN_SAMPLES, matches: LINEUP_MIN_MATCHES }), href: "/upload", cta: t("lineups.addMatch") },
      };
    }

    const { matches, names } = await loadSeenMatches(prisma, userId, map, team);
    await backfill(matches);
    const itemCtx: ItemContext = { config, names, mastered: await loadMastered(prisma, userId, map), inSet };
    const dates = Object.fromEntries(matches.map((m) => [m.id, formatShortDate(m.date)]));

    if (tab === "set") {
      const teamPicker: Picker[] =
        memberships.length > 1 ? [{ label: t("lineups.team"), value: teamId!, options: memberships.map((m) => ({ value: m.team.id, label: m.team.name, href: href({ team: m.team.id }) })) }] : [];
      if (!team) return { ...common, sections: [], empty: { title: t("lineups.setNoTeam"), text: t("lineups.setNoTeamText"), href: "/team", cta: t("lineups.setCreateTeam") } };
      const ids = matches.filter((m) => m.team).map((m) => m.id);
      const [{ throws }, ways] = await Promise.all([loadSeenThrows(prisma, ids, placeOf), loadWays(prisma, set.map((s) => s.groupId), placeOf, map)]);
      const entries = teamSet(set.flatMap((s) => ways.get(s.groupId) ?? []), throws, team.roster);
      const items = entries.map((e): LineupItem => ({ ...wayItem(e, itemCtx), side: e.throws.length > 0 ? wayItem(e, itemCtx).side : "both" }));
      return {
        ...common,
        dates,
        pickers: teamPicker,
        roster: rosterNames(team, names),
        sections: items.length > 0 ? [{ id: "lineups.set", title: t("lineups.someoneKnows"), items, summary: `${entries.filter((e) => e.known > 0).length}/${entries.length}`, info: t("lineups.setInfo") }] : [],
        empty: { title: t("lineups.setEmpty"), text: t(editTeamId ? "lineups.setEmptyText" : "lineups.setEmptyPlayer"), href: href({ tab: null }), cta: t("lineups.tabMatches") },
      };
    }

    const noMatch = { title: t("lineups.noMatches", { map: mapDisplayName(map) }), text: t("lineups.noMatchesText"), href: "/upload", cta: t("lineups.addMatch") };
    if (matches.length === 0) return { ...common, sections: [], empty: noMatch };
    const one = params.match === "all" ? null : (matches.find((m) => m.id === params.match) ?? matches[0]);
    const chosen = one ? [one] : matches;
    const { throws, ways } = await loadSeenThrows(prisma, matches.map((m) => m.id), placeOf);
    const side = chooseSide(chosen, params.who, names, { us: t("lineups.us"), them: t("lineups.them") });
    const found = matchLineups(throws.filter(side.keep), ways, new Set(chosen.map((m) => m.id)), placeOf);
    const link = (next: { match?: string; who?: string }) => href({ match: params.match, who: params.who, ...next });
    const score = (m: SeenMatch) => (m.ourSide === "T" ? `${m.scoreT}:${m.scoreCT}` : `${m.scoreCT}:${m.scoreT}`);
    const sections: ListSection[] = [
      { id: "lineups.repeated", title: t("lineups.repeated"), items: found.repeated.map((w) => wayItem(w, itemCtx)), info: t("lineups.repeatedInfo") },
      { id: "lineups.mixed", title: t("lineups.mixed"), items: found.mixed.map((m) => mixedItem(m, itemCtx)), info: t("lineups.mixedInfo") },
    ];
    return {
      ...common,
      dates,
      pickers: [
        {
          label: t("lineups.match"),
          value: one?.id ?? "all",
          options: [
            ...(matches.length > 1 ? [{ value: "all", label: t("lineups.allMatches", { n: matches.length }), href: link({ match: "all", who: undefined }) }] : []),
            ...matches.map((m) => ({ value: m.id, label: `${formatShortDate(m.date)} · ${score(m)}`, href: link({ match: m.id, who: undefined }) })),
          ],
        },
      ],
      choices: side.choices.map((c: SideChoice) => ({ href: link({ who: c.value }), label: c.label, active: c.active })),
      sections: sections.filter((s) => s.items.length > 0),
      pairs: found.pairs.map((w) => wayItem(w, itemCtx)),
      empty: { title: t("lineups.noneTitle"), text: t(throws.length === 0 ? "lineups.noThrows" : "lineups.noneRepeated"), ...(matches.length > 1 && one && { href: link({ match: "all", who: undefined }), cta: t("lineups.allMatches", { n: matches.length }) }) },
    };
  }

  /** Matches analysed before the utility analysis or before throws were grouped, a few per view. */
  async function backfill(matches: SeenMatch[]) {
    const ids = matches.map((m) => m.id);
    const missing = await prisma.match.findMany({
      where: { id: { in: ids }, utility: { none: {} }, rounds: { some: { ticks: { isNot: null } } } },
      select: { id: true },
      orderBy: { date: "desc" },
      take: BACKFILL_PER_VIEW,
    });
    for (const m of missing) {
      try {
        await computeAndPersistUtility(prisma, m.id);
      } catch (error) {
        console.error(`[lineups] utility backfill failed match=${m.id}:`, error);
      }
    }
    await catchUpLineups(prisma, map, ids);
  }
}

interface Loaded {
  setSize: number;
  pickers: Picker[];
  choices: Array<{ label: string; href: string; active: boolean }>;
  sections: ListSection[];
  pairs: LineupItem[];
  roster?: Array<{ steamId: string; name: string }>;
  dates: Record<string, string>;
  mark: Px | null;
  back: { href: string; label: string } | null;
  empty: { title: string; text: string; href?: string; cta?: string };
}

/** The roster under their in-game names, or the account name of somebody without a match here. */
function rosterNames(team: TeamContext, names: ReadonlyMap<string, string>) {
  const account = new Map(team.members.map((m) => [m.steamId ?? m.user.steamId, m.user.name]));
  return team.roster.map((steamId) => ({ steamId, name: names.get(steamId) ?? account.get(steamId) ?? steamId.slice(-4) }));
}
