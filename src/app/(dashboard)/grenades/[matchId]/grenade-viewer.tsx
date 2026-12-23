"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, X } from "lucide-react";
import { UtilityTargetsMap } from "@/components/maps/utility-targets-map";
import { groupTargets, listed, MIN_JUDGED, playerRows, repeatedThrows, splitTarget, tally, throwerRoutes, wasteOf, wastedRepeats, type Repeat, type Tally, type UtilityEvent, type UtilityTarget } from "@/components/maps/utility-targets";
import { Panel, ReplayLink, Studio, StudioColumns, StudioHeader, usePanel } from "@/components/studio";
import { Button, InfoPopover, LazyDetails } from "@/components/ui";
import { CHANGE_FROM, FIRE_MIN_HP, HE_MIN_HP, isJudged } from "@/lib/analysis/utility-verdict";
import type { RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import type { UtilityTargetsData } from "@/app/api/matches/[matchId]/grenades/targets";
import { RepeatList, TargetList, Unjudged, VerdictLegend } from "./target-list";
import { clockText, money, replayTick } from "./throw-text";
import { FILTER_TYPES, homeFilter, passes, UtilityFilters, type FilterType, type PlayerInfo, type UtilityFilter } from "./utility-filters";
import { PlayerTable, ThrowTable } from "./utility-tables";

const PANEL = { repeats: "grenades.repeats", targets: "grenades.targets", players: "grenades.players", map: "grenades.map" };

/** Repeated throws listed; the rest is on /lineups. */
const MAX_REPEATS = 4;

interface Props {
  matchId: string;
  /** "de_nuke"; `mapName` is how it reads. */
  map: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  players: PlayerInfo[];
  rounds: number;
  score: { CT: number; T: number };
  /** The lineup the screen opens on: ours, else the winners. */
  home: "CT" | "T";
  /** "Nasi" / "Rywale", or "nick +4" for both when nobody of ours played. */
  teamNames: Record<"CT" | "T", string>;
  /** We won. */
  won: boolean;
}

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; data: UtilityTargetsData };

/** Where grenades land, how many did something, from where and by whom; "no effect" adds what it cost. */
export function GrenadeViewer({ matchId, map, mapName, mapConfig, players, rounds, score, home, teamNames, won }: Props) {
  const t = useT();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<UtilityFilter>(() => homeFilter(home));
  const [waste, setWaste] = useState(false);
  const [selected, setSelected] = useState<{ key: string; pinned: boolean } | null>(null);
  const [focused, setFocused] = useState<readonly UtilityEvent[]>([]);

  useEffect(() => {
    const abort = new AbortController();
    setLoad({ state: "loading" });
    fetch(`/api/matches/${matchId}/grenades?view=targets`, { signal: abort.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setLoad({ state: "ready", data: (await res.json()) as UtilityTargetsData });
      })
      .catch(() => {
        if (!abort.signal.aborted) setLoad({ state: "error" });
      });
    return () => abort.abort();
  }, [matchId, attempt]);

  const teamOf = useMemo(() => new Map(players.map((p) => [p.steamId, p.team])), [players]);
  const data = load.state === "ready" ? load.data : null;
  const events = useMemo(() => (data?.events ?? []).filter((e) => passes(e, filter, teamOf)), [data, filter, teamOf]);
  // A name in the table picks a player: the others stay to pick from and compare with.
  const compared = useMemo(() => (data?.events ?? []).filter((e) => passes(e, filter, teamOf, true)), [data, filter, teamOf]);
  const onMap = useMemo(() => events.filter((e) => e.type !== "DECOY"), [events]);
  const total = useMemo(() => tally(onMap), [onMap]);
  const throws = useMemo(() => listed(events, waste), [events, waste]);
  const targets = useMemo(() => groupTargets(onMap, waste), [onMap, waste]);
  // The rings: a target with many grenades stands on the map as its real clusters.
  const rings = useMemo(() => targets.flatMap(splitTarget), [targets]);
  // The map opens on the lineup's busy places over the whole match: other filters don't move it.
  const lineup = filter.who === "all" ? "all" : `team:${teamOf.get(filter.who) ?? filter.who.slice(5)}`;
  const area = useMemo(() => {
    const whole = { ...homeFilter("CT"), who: lineup };
    const thrown = (data?.events ?? []).filter((e) => e.type !== "DECOY" && passes(e, whole, teamOf));
    return groupTargets(thrown).flatMap(splitTarget).flatMap((x) => (x.judged >= MIN_JUDGED ? [x.at] : []));
  }, [data, lineup, teamOf]);
  const repeats = useMemo(() => {
    const all = repeatedThrows(onMap, data?.elsewhere);
    return (waste ? wastedRepeats(all) : all).slice(0, MAX_REPEATS);
  }, [onMap, data, waste]);
  const rows = useMemo(() => playerRows(compared.filter((e) => e.type !== "DECOY"), waste), [compared, waste]);
  const results = useMemo(() => typeResults(data?.events ?? [], filter, teamOf), [data, filter, teamOf]);

  const pickable = (x: UtilityTarget) => !waste || wasteOf(x) > 0;
  const ring = rings.find((x) => x.key === selected?.key && pickable(x));
  const target = targets.find((x) => x.key === (ring?.parent ?? selected?.key) && pickable(x)) ?? null;
  const part = ring?.parent && target ? ring : null;
  const shown = part ?? target;
  const inTarget = shown ? listed(shown.events, waste) : [];
  const focus = useMemo(() => {
    const shown = new Set(events.map((e) => e.id));
    return focused.filter((e) => shown.has(e.id));
  }, [events, focused]);
  // The replay button opens the grenade under the pointer, else the first one listed.
  const judged = inTarget.filter((e) => isJudged(e.verdict));
  const moment = target ? (focus[0] ?? throwerRoutes(judged.length > 0 ? judged : inTarget)[0]?.events[0] ?? null) : null;

  const select = useCallback((key: string | null, pinned: boolean) => {
    setSelected(key ? { key, pinned } : null);
    setFocused([]);
  }, []);

  const repeat = repeats.find((r) => focus.length > 1 && r.events[0].id === focus[0].id)?.key ?? null;
  const pickRepeat = (r: Repeat) => {
    // Landings at the edge of two callouts: the ring most of them are in.
    const inside = (x: UtilityTarget) => x.events.filter((e) => r.events.includes(e)).length;
    const most = rings.reduce((best, x) => (inside(x) > inside(best) ? x : best), rings[0]);
    setSelected({ key: most.key, pinned: true });
    setFocused(r.events);
  };

  const mapPanel = usePanel(PANEL.map);
  const showMap = () => {
    mapPanel.show();
    document.getElementById("panel-grenades-map")?.closest("section")?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const wholeMatch = filter.round == null && filter.side === "all" && filter.hidden.length === 0;
  const empty = data && data.events.length === 0;
  // Stands in for the map and the lists: on a phone a message under an empty map would go unseen.
  const status =
    load.state === "loading" ? null : load.state === "error" ? (
      <div role="alert" className="flex flex-wrap items-center gap-3 px-3 py-6 text-sm sm:px-5">
        {t("grenadesView.error")}
        <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>{t("grenadesView.retry")}</Button>
      </div>
    ) : empty ? (
      <p className="px-3 py-6 text-sm text-[var(--text-secondary)] sm:px-5">{t("grenadesView.none")}</p>
    ) : onMap.length === 0 || (waste && wasteOf(total) === 0) ? (
      <div className="flex flex-wrap items-center gap-3 px-3 py-6 text-sm text-[var(--text-secondary)] sm:px-5">
        {t("grenadesView.noneFiltered")}
        <Button variant="secondary" size="sm" onClick={() => { setFilter(homeFilter(home)); setWaste(false); }}>{t("grenadesView.clear")}</Button>
      </div>
    ) : null;

  const away = home === "CT" ? "T" : "CT";
  // Whose grenades the big number counts.
  const who = filter.who === "all" ? t("grenadesView.everyone") : (players.find((p) => p.steamId === filter.who)?.name ?? teamNames[filter.who === "team:T" ? "T" : "CT"]);

  const shareOf = (x: Tally) => (
    <>
      <span className="text-[var(--text-primary)]">{waste ? wasteOf(x) : x.worked}</span>
      <span className="text-[var(--text-tertiary)]">/{x.judged}</span>
    </>
  );
  const share = shareOf(total);

  return (
    <Studio>
      <StudioHeader
        title={
          <span className="flex min-w-0 items-center gap-1">
            <Link
              href="/grenades"
              aria-label={t("grenadesView.back")}
              className="-ml-2 grid h-11 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
            >
              <ChevronLeft aria-hidden className="h-5 w-5" />
            </Link>
            <span className="truncate">{mapName}</span>
          </span>
        }
        center={
          total.judged > 0 ? (
            <p className="flex items-baseline gap-2.5 whitespace-nowrap font-mono text-[34px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[44px]">
              <span>{share}</span>
              <Unit
                text={
                  waste ? (
                    <>
                      {t("grenadesView.wasteUnit")} <span className="ml-1 font-mono [word-spacing:-0.3em]">{money(total.wasteCost)}</span>
                    </>
                  ) : (
                    <>
                      {t("grenadesView.worked")}
                      {total.neutral > 0 && <span className="ml-2 @[60rem]/studio:ml-0 @[60rem]/studio:block"><Unjudged n={total.neutral} /></span>}
                    </>
                  )
                }
                who={who}
              />
            </p>
          ) : undefined
        }
        meta={
          <span className="font-mono text-base font-semibold tabular-nums">
            <span className={won ? "text-[var(--accent-2)]" : undefined}>{score[home]}</span>
            <span className="text-[var(--text-tertiary)]">:</span>
            <span className="text-[var(--text-secondary)]">{score[away]}</span>
          </span>
        }
      />
      {load.state !== "error" && !empty && (
        <div className={load.state === "loading" ? "invisible" : undefined}>
          <UtilityFilters
            filter={filter}
            onChange={setFilter}
            waste={waste}
            onWaste={setWaste}
            results={results}
            players={players}
            rounds={rounds}
            home={home}
            teamNames={teamNames}
          />
        </div>
      )}
      {status ?? (
        <StudioColumns
          // On a phone the map comes first: the list under it explains the ring just tapped.
          className="border-b border-[var(--border)] [&>*:last-child]:order-first [&>*:last-child]:border-b [&>*:last-child]:border-[var(--border)] [&>*:first-child]:border-b-0 @[60rem]/studio:[&>*:last-child]:order-none @[60rem]/studio:[&>*:last-child]:border-b-0"
          left={{
            panels: [...(repeats.length > 0 ? [PANEL.repeats] : []), PANEL.targets, PANEL.players],
            content: (
              <>
                {repeats.length > 0 && (
                  <Panel
                    id={PANEL.repeats}
                    title={t("grenadesView.repeats")}
                    summary={repeats.map((r) => `${waste ? r.events.length - r.worked : r.worked}/${r.events.length}`).join(" ")}
                    actions={
                      <span className="ml-auto flex items-center py-1.5">
                        <InfoPopover label={t("grenadesView.repeatsInfoLabel")}>{t("grenadesView.repeatsInfo", { n: CHANGE_FROM })}</InfoPopover>
                      </span>
                    }
                    className="!grow-0"
                    bodyClassName="@container/targets"
                  >
                    <RepeatList repeats={repeats} waste={waste} mapConfig={mapConfig} lineupsHref={(r) => `/lineups?${new URLSearchParams({ map, match: matchId, ...(r.wayId && { lineup: r.wayId }) })}`} selected={repeat} onSelect={pickRepeat} />
                  </Panel>
                )}
                <Panel
                  id={PANEL.targets}
                  title={t("grenadesView.targets")}
                  summary={share}
                  actions={
                    <span className="ml-auto flex items-center gap-3 py-1.5">
                      {data && !empty && <VerdictLegend {...total} waste={waste} />}
                      {/* Not in the server's HTML: the popover's id there can differ from the browser's. */}
                      {data && <Rules />}
                    </span>
                  }
                  className="!grow-0"
                  bodyClassName="@container/targets"
                >
                  {load.state === "loading" ? (
                    <p role="status" className="px-3 py-6 text-sm text-[var(--text-secondary)] sm:px-5">{t("grenadesView.loading")}</p>
                  ) : (
                    <TargetList
                      targets={targets}
                      parts={rings}
                      waste={waste}
                      selected={target?.key ?? null}
                      part={part}
                      pinned={selected?.pinned ?? false}
                      onSelect={(key) => select(key, false)}
                      focus={focus}
                      onFocus={(e) => setFocused([e])}
                      onMap={showMap}
                    />
                  )}
                </Panel>
                <Panel
                  id={PANEL.players}
                  title={t("grenadesView.players")}
                  summary={rows[0] && <span className="truncate">{rows[0].player} {waste ? money(rows[0].wasteCost) : `${rows[0].worked}/${rows[0].judged}`}</span>}
                  bodyClassName="@container/targets"
                >
                  {load.state === "ready" && (
                    <PlayerTable
                      rows={rows}
                      waste={waste}
                      pocket={wholeMatch ? (data?.pocket ?? null) : null}
                      teamOf={teamOf}
                      picked={teamOf.has(filter.who) ? filter.who : null}
                      onPick={(who) => setFilter({ ...filter, who: who ?? `team:${teamOf.get(filter.who) ?? home}` })}
                    />
                  )}
                </Panel>
              </>
            ),
          }}
          right={{
            panels: [PANEL.map],
            content: (
              <Panel
                id={PANEL.map}
                title={t("grenadesView.map")}
                // A long list beside it scrolls; the map and its replay button stay in view.
                className="@[60rem]/studio:sticky @[60rem]/studio:top-0 @[60rem]/studio:!grow-0"
                actions={
                  shown && (
                    <span className="ml-auto flex min-w-0 items-center gap-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => select(null, false)}
                        aria-label={t("grenadesView.unselect")}
                        className="flex h-8 min-w-0 items-center gap-2 rounded-md border border-[var(--border)] px-2 text-sm hover:border-[var(--border-hover)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
                      >
                        <b className="truncate font-display font-semibold">{shown.name ?? t("grenadesView.unnamed")}</b>
                        {shown.judged > 0 && <span className="shrink-0 font-mono font-semibold tabular-nums">{shareOf(shown)}</span>}
                        <X aria-hidden className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                      </button>
                      {moment && (
                        <>
                          <span className="hidden shrink-0 font-mono text-sm tabular-nums text-[var(--text-secondary)] sm:inline">
                            R{moment.round} {moment.clock != null && clockText(moment.clock)}
                          </span>
                          {(["icon", "md"] as const).map((size) => (
                            <ReplayLink
                              key={size}
                              size={size}
                              className={size === "icon" ? "sm:hidden" : "max-sm:hidden"}
                              target={{ matchId, round: moment.round, tick: replayTick(moment), player: moment.steamId }}
                              time={moment.clock != null ? clockText(moment.clock) : undefined}
                            />
                          ))}
                        </>
                      )}
                    </span>
                  )
                }
              >
                <UtilityTargetsMap
                  targets={rings}
                  mapName={mapName}
                  mapConfig={mapConfig}
                  waste={waste}
                  selected={shown?.key ?? null}
                  onSelect={(key) => select(key, true)}
                  focus={focus}
                  area={area}
                  label={t("grenadesView.mapLabel", { map: mapName })}
                  className="rounded-none border-0 shadow-none"
                />
              </Panel>
            ),
          }}
        />
      )}
      {throws.length > 0 && (
        <LazyDetails
          className="group/throws"
          summary={
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 font-display text-sm font-semibold uppercase tracking-[0.08em] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 [&::-webkit-details-marker]:hidden">
              <ChevronDown aria-hidden className="h-4 w-4 -rotate-90 text-[var(--text-secondary)] transition-transform group-open/throws:rotate-0" />
              {t("grenadesView.throws")}
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">{throws.length}</span>
            </summary>
          }
        >
          <ThrowTable events={throws} mapConfig={mapConfig} />
        </LazyDetails>
      )}
    </Studio>
  );
}

/** What the big number counts, and whose; on a wide screen the filter beside it already says whose. */
function Unit({ text, who }: { text: ReactNode; who: string }) {
  return (
    <span className="min-w-0 self-center text-sm font-normal leading-tight tracking-normal text-[var(--text-secondary)]">
      <span className="block font-sans">{text}</span>
      <span className="block max-w-36 truncate font-sans text-[var(--text-primary)] sm:max-w-56 @[60rem]/studio:hidden">{who}</span>
    </span>
  );
}

/** How each type did, under every filter but the types themselves. */
function typeResults(events: UtilityEvent[], filter: UtilityFilter, teamOf: Map<string, "CT" | "T">): Record<FilterType, Tally> {
  const open = events.filter((e) => passes(e, { ...filter, hidden: [] }, teamOf));
  return Object.fromEntries(FILTER_TYPES.map((type) => [type, tally(open.filter((e) => e.type === type))])) as Record<FilterType, Tally>;
}

function Rules() {
  const t = useT();
  return (
    <InfoPopover label={t("grenadesView.infoLabel")}>
      <ul className="space-y-1.5">
        <li>{t("grenadesView.infoHe", { hp: HE_MIN_HP })}</li>
        <li>{t("grenadesView.infoFlash")}</li>
        <li>{t("grenadesView.infoMolotov", { hp: FIRE_MIN_HP })}</li>
        <li>{t("grenadesView.infoTeam")}</li>
        <li>{t("grenadesView.infoSmoke")}</li>
        <li>{t("grenadesView.infoSample", { n: MIN_JUDGED })}</li>
        <li>{t("grenadesView.infoPocket")}</li>
      </ul>
    </InfoPopover>
  );
}
