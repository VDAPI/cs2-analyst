import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { LineupsView, type Hero, type ListSection, type Picker } from "@/components/lineups/lineups-view";
import type { DetailContext } from "@/components/lineups/lineup-detail";
import type { LineupItem, Px } from "@/components/lineups/types";
import { canTrain, LINEUP_MIN_MATCHES, LINEUP_MIN_SAMPLES, type Lineup } from "@/lib/analysis/lineups";
import { CHANGE_FROM } from "@/lib/analysis/utility-verdict";
import { findingCopy } from "@/lib/coach/copy";
import { getT } from "@/lib/i18n/server";
import { pluralForm, type MessageKey } from "@/lib/i18n/translate";
import { ensureMatchLineups } from "@/lib/lineups/backfill";
import { loadLineupBase, loadWays } from "@/lib/lineups/base";
import { loadBetter } from "@/lib/lineups/better";
import { loadChosenThrows, loadSeenMatches, loadSeenThrows } from "@/lib/lineups/load";
import { lineupPlaces } from "@/lib/lineups/names";
import { loadMastered } from "@/lib/lineups/persist";
import { matchLineups, rowOfLineup, teamSet, wayInMatches } from "@/lib/lineups/view";
import { getTeamContext, type TeamContext } from "@/lib/team/load";
import { canManageContent } from "@/lib/team/roster";
import { cfgFileName, execName } from "@/lib/training/cfg";
import type { LineupPick } from "@/lib/training/lineup-trainer";
import { findingPractice } from "@/lib/training/persist";
import { formatShortDate } from "@/lib/utils/formatters";
import { MAP_CONFIGS, radarConfigFor } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { baseItem, byResult, chooseSide, matchScore, mixedItem, toPx, wayItem, whoThrew, type ItemContext } from "./data";

/**
 * /lineups — grenades worth repeating. "Z meczów": what our players threw the
 * same way in one match (or all of them), whether it worked and who can do it.
 * "Zestaw": the lineups the team keeps, and who has learned them. "Baza":
 * lineups repeated across matches, without names (S11, S22). Reads only what it
 * shows; the parse worker keeps the throws of every match in groups.
 * `?finding=` (report, replay) shows the lineups to practise after a mistake;
 * `?match=&lineup=<LineupGroup.id>` (grenades) opens the row of that lineup.
 */

interface Props {
  searchParams: Promise<{ map?: string; tab?: string; match?: string; who?: string; team?: string; show?: string; finding?: string; lineup?: string }>;
}

type Tab = "matches" | "set" | "base";
type Show = "all" | "todo" | "mastered";
const SHOW_KEY: Record<Show, MessageKey> = { all: "lineups.showAll", todo: "lineups.showTodo", mastered: "lineups.showMastered" };
const REPEATED_KEY: Record<"one" | "few" | "many", MessageKey> = { one: "lineups.repeatedOne", few: "lineups.repeatedFew", many: "lineups.repeatedMany" };
const REASON_KEY: Record<LineupPick["reason"], MessageKey> = {
  target: "lineups.practiceTarget",
  same_spot: "lineups.practiceSame",
  nearby: "lineups.practiceNearby",
};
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
    mapName: mapDisplayName(map),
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
        hero={null}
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
  const cfgFile = cfgFileName("lineups", map);
  return (
    <LineupsView
      key={[map, tab, params.match, params.who, params.finding, params.show, params.lineup, teamId].join("|")}
      {...screen}
      tabs={tabs(data.setSize)}
      hero={data.hero ?? null}
      pending={data.pending}
      hidden={data.hidden}
      pickers={data.pickers}
      choices={data.choices}
      sections={data.sections}
      pairs={data.pairs}
      roster={data.roster}
      mark={data.mark}
      ctx={ctx}
      back={data.back}
      empty={data.empty}
      cfg={{ file: cfgFile, exec: execName(cfgFile) }}
      open={data.open}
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
    const [{ matches, names }, mastered] = await Promise.all([loadSeenMatches(prisma, userId, map, team), loadMastered(prisma, userId, map)]);

    if (tab === "base") {
      const base = await loadLineupBase(prisma, map, placeOf, userId);
      const itemCtx: ItemContext = { config, names: new Map(), mastered, inSet };
      if (practice) {
        // The finding's picks with this screen's names.
        const byKey = new Map(base.map((l) => [l.key, l]));
        const items = practice.picks.map((p) => baseItem(byKey.get(p.lineup.key) ?? p.lineup, itemCtx, t(REASON_KEY[p.reason], { off: p.offBy })));
        const copy = findingCopy(practice.type, locale);
        return {
          ...common,
          sections: items.length > 0 ? [{ id: "lineups.practice", title: t("lineups.practiceTitle"), items, info: copy.drill }] : [],
          mark: practice.thrown ? toPx(config, practice.thrown.land) : null,
          back: { href: `/report/${practice.matchId}?player=${practice.steamId}`, label: `${copy.label} · R${practice.roundNumber}` },
          empty: { title: t("lineups.practiceTitle"), text: t(practice.thrown ? "lineups.practiceNone" : "lineups.practiceNoThrow"), href: href({ tab: "base", finding: null }), cta: t("lineups.tabBase") },
        };
      }
      const usable = base.filter((l) => l.type !== "DECOY" && canTrain(l));
      const shown = usable.filter((l) => show === "all" || (show === "mastered") === mastered.has(l.key));
      // What only the viewer and their team see is said once, in the title.
      const section = (id: string, title: string, own: boolean): ListSection[] => {
        const fits = (l: Lineup) => !!l.own === own;
        const items = shown.slice(0, MAX_BASE).filter(fits).map((l) => baseItem(l, itemCtx));
        const all = shown.filter(fits).length;
        // The header has the total, so one whole section needs no number.
        const count = items.length < all ? t("lineups.cut", { n: items.length, total: all }) : all < usable.length || show !== "all" ? String(all) : undefined;
        return items.length > 0 ? [{ id, title, items, count, info: t("lineups.baseInfo", { samples: LINEUP_MIN_SAMPLES, matches: LINEUP_MIN_MATCHES }) }] : [];
      };
      return {
        ...common,
        hero: shown.length > 0 && show === "all" ? { value: String(usable.filter((l) => mastered.has(l.key)).length), of: usable.length, unit: t("lineups.masteredUnit") } : null,
        choices: base.length > 0 ? (Object.keys(SHOW_KEY) as Show[]).map((s) => ({ href: href({ tab: "base", show: s === "all" ? null : s }), label: t(SHOW_KEY[s]), active: s === show })) : [],
        open: params.lineup,
        sections: [...section("lineups.own", t("lineups.ownOnly"), true), ...section("lineups.base", t("lineups.baseCommon"), false)],
        empty: params.finding
          ? { title: t("lineups.practiceTitle"), text: t("lineups.practiceNotFound"), href: href({ tab: "base", finding: null }), cta: t("lineups.tabBase") }
          : base.length > 0
            ? { title: t(SHOW_KEY[show]), text: t("lineups.emptyFiltered") }
            : { title: t("lineups.emptyTitle"), text: t("lineups.emptyText", { samples: LINEUP_MIN_SAMPLES, matches: LINEUP_MIN_MATCHES }), href: "/upload", cta: t("lineups.addMatch") },
      };
    }

    const itemCtx: ItemContext = { config, names, mastered, inSet };
    const dates = Object.fromEntries(matches.map((m) => [m.id, formatShortDate(m.date)]));

    if (tab === "set") {
      const teamPicker: Picker[] =
        memberships.length > 1 ? [{ label: t("lineups.team"), value: teamId!, options: memberships.map((m) => ({ value: m.team.id, label: m.team.name, href: href({ team: m.team.id }) })) }] : [];
      if (!team) return { ...common, sections: [], empty: { title: t("lineups.setNoTeam"), text: t("lineups.setNoTeamText"), href: "/team", cta: t("lineups.setCreateTeam") } };
      const ours = matches.filter((m) => m.team);
      const kept = set.map((x) => x.groupId);
      const [throws, ways] = await Promise.all([loadSeenThrows(prisma, ours.map((m) => m.id), kept), loadWays(prisma, userId, map, kept, placeOf)]);
      const entries = teamSet(kept.flatMap((id) => ways.get(id) ?? []), throws, team.roster);
      const better = await loadBetter(prisma, userId, map, matches.map((m) => m.id), entries.filter((e) => e.change > 0), placeOf);
      const items = entries.map((e): LineupItem => {
        const item = wayItem(e, { ...itemCtx, better });
        return { ...item, side: e.throws.length > 0 ? item.side : "both" };
      });
      const known = entries.filter((e) => e.known > 0).length;
      return {
        ...common,
        dates,
        pending: ours.filter((m) => !m.ready).length,
        hidden: kept.length - entries.length,
        pickers: teamPicker,
        roster: rosterNames(team, names),
        hero: kept.length > 0 ? { value: String(known), of: kept.length, unit: t("lineups.setReady"), who: teamPicker.length === 0 ? team.team.name : undefined } : null,
        sections: items.length > 0 ? [{ id: "lineups.set", title: t("lineups.tabSet"), items, info: t("lineups.setInfo") }] : [],
        empty: { title: t("lineups.setEmpty"), text: t(editTeamId ? "lineups.setEmptyText" : "lineups.setEmptyPlayer"), href: href({ tab: null }), cta: t("lineups.tabMatches") },
      };
    }

    const noMatch = { title: t("lineups.noMatches", { map: mapDisplayName(map) }), text: t("lineups.noMatchesText"), href: "/upload", cta: t("lineups.addMatch") };
    if (matches.length === 0) return { ...common, sections: [], empty: noMatch };
    const withUs = matches.filter((m) => m.ourSide);
    const linked = params.lineup ? await prisma.lineupGroupThrow.findMany({ where: { groupId: params.lineup, matchId: { in: matches.map((m) => m.id) } }, select: { matchId: true, steamId: true } }) : [];
    const one = params.match === "all" && withUs.length > 1 ? null : (matches.find((m) => m.id === params.match) ?? matches.find((m) => linked.some((x) => x.matchId === m.id)) ?? matches[0]);
    if (one && !one.ready) await ensureMatchLineups(prisma, one.id);
    const chosen = one ? [one] : withUs;
    const who = params.who ?? (one ? whoThrew(one, linked.filter((x) => x.matchId === one.id).map((x) => x.steamId)) : undefined);
    const side = chooseSide(chosen, who, { us: t("lineups.us"), them: t("lineups.them") });
    const chosenIds = new Set(chosen.map((m) => m.id));
    const throws = await loadChosenThrows(prisma, [...chosenIds], matches.filter((m) => !chosenIds.has(m.id)).map((m) => m.id), side.keep);
    const ways = await loadWays(prisma, userId, map, [...new Set(throws.map((x) => x.groupId))], placeOf);
    const found = matchLineups(throws, ways, chosenIds, placeOf);
    const link = (next: { match?: string; who?: string }) => href({ match: params.match ?? (params.lineup && one?.id), who, ...next });
    // A link from /grenades to a throw nobody repeated: its row comes on top.
    const row = params.lineup ? rowOfLineup(found, params.lineup) : null;
    const once = params.lineup && !row ? ways.get(params.lineup) : undefined;
    const single = once && wayInMatches(once, throws.filter((x) => x.groupId === once.key), chosenIds);
    const bad = side.rivals ? [] : [...(single ? [single] : []), ...found.repeated, ...found.mixed, ...found.pairs].filter((w) => w.change > 0);
    const matchCtx: ItemContext = { ...itemCtx, rivals: side.rivals, better: await loadBetter(prisma, userId, map, matches.map((m) => m.id), bad, placeOf) };
    const pairs = byResult(found.pairs.map((w) => wayItem(w, matchCtx)));
    // Nothing thrown three times: the pairs are the list, not a line under an empty one.
    const repeats = found.repeated.length > 0;
    const main = [
      { n: found.repeated.length, unit: t(REPEATED_KEY[pluralForm(locale, found.repeated.length)]) },
      { n: pairs.length, unit: t("lineups.pairs") },
      { n: found.mixed.length, unit: t("lineups.mixed").toLowerCase() },
    ].find((x) => x.n > 0);
    const sections: ListSection[] = [
      { id: "lineups.linked", title: t("lineups.linked"), items: single ? [wayItem(single, matchCtx)] : [] },
      { id: "lineups.repeated", title: t("lineups.repeated"), items: byResult(found.repeated.map((w) => wayItem(w, matchCtx))), info: t("lineups.repeatedInfo", { n: CHANGE_FROM }) },
      { id: "lineups.twice", title: t("lineups.twice"), items: repeats ? [] : pairs, info: t("lineups.twiceInfo") },
      { id: "lineups.mixed", title: t("lineups.mixed"), items: byResult(found.mixed.map((m) => mixedItem(m, matchCtx))), count: String(found.mixed.length), info: t(side.rivals ? "lineups.mixedInfoRivals" : "lineups.mixedInfo") },
    ];
    const allMatches = { value: "all", label: t("lineups.allMatches", { n: withUs.length }), href: link({ match: "all", who: undefined }) };
    return {
      ...common,
      dates,
      pickers: [
        {
          label: t("lineups.match"),
          value: one?.id ?? "all",
          options: [
            ...(withUs.length > 1 ? [allMatches] : []),
            ...matches.map((m) => ({ value: m.id, label: `${formatShortDate(m.date)} · ${matchScore(m)}`, href: link({ match: m.id, who: undefined }) })),
          ],
        },
      ],
      hero: main ? { value: String(main.n), unit: main.unit } : null,
      pending: one ? 0 : chosen.filter((m) => !m.ready).length,
      choices: side.choices.map((c) => ({ href: link({ who: c.value }), label: c.label, active: c.active })),
      sections: sections.filter((s) => s.items.length > 0),
      pairs: repeats ? pairs : [],
      open: row ?? single?.key,
      empty: { title: t("lineups.noneTitle"), text: t(throws.length === 0 ? "lineups.noThrows" : "lineups.noneRepeated"), ...(withUs.length > 1 && one && { href: allMatches.href, cta: allMatches.label }) },
    };
  }
}

interface Loaded {
  setSize: number;
  hero?: Hero | null;
  /** Matches the parse worker has not put into groups yet. */
  pending?: number;
  /** Of the set: thrown only in matches the team can't open, so not shown. */
  hidden?: number;
  pickers: Picker[];
  choices: Array<{ label: string; href: string; active: boolean }>;
  sections: ListSection[];
  pairs: LineupItem[];
  /** Key of the row to open. */
  open?: string;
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
