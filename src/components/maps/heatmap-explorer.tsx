"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, X } from "lucide-react";
import { Panel, Studio, StudioColumns, StudioHeader } from "@/components/studio";
import { Button, InfoPopover } from "@/components/ui";
import { Segmented, ToolSelect } from "@/components/tools/segmented";
import {
  DEFAULT_MATCHES,
  heatPoints,
  MIN_DUELS,
  MIN_REGION_DUELS,
  regionBalance,
  winShare,
  zoneBalance,
  zoneDetail,
  zoneVerdict,
  type HeatEvent,
  type HeatFilter,
  type Side,
  type ZoneVerdict,
} from "@/lib/analysis/duel-zones";
import type { HeatScope, ZoneShapes } from "@/lib/analysis/duel-zones-load";
import { balanceText } from "@/lib/canvas/zone-balance";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { formatShortDate } from "@/lib/utils/formatters";
import { HeatmapMatches, MATCHES_PANEL } from "./heatmap-matches";
import { HeatmapPoints, PickedPoint, POINTS_PANEL, PointTypes, type PointType } from "./heatmap-points";
import { DETAIL_PANELS, ZoneDetail } from "./zone-detail";
import { VERDICT_TEXT, ZoneList } from "./zone-list";
import { ZoneMap, type ZoneMapLayer } from "./zone-map";
import { MAP_LINE, ZoneRegionStrip } from "./zone-region-strip";
import { useMapRadar, useZoneScene } from "./zone-scene";

const ZONES_PANEL = "heatmapy.strefy";
const MAP_PANEL = "heatmapy.mapa";

type Who = "ours" | "rivals" | "all";

interface HeatmapExplorerProps {
  /** One match, or every match on a map with the latest ones picked. */
  matchId?: string;
  map: string;
  mapName: string;
  scope: HeatScope;
  shapes: ZoneShapes;
  /** Matches behind "Last n" on this map; 0 = nothing beyond this match. */
  recent: number;
  /** Those are matches we played, also when this one is not. */
  recentOurs: boolean;
  tradeSeconds: number;
}

/**
 * /heatmaps: where a lineup wins its duels and where it dies. The filters and
 * the opened position live in the address, so coming back from the replay
 * shows the same thing; they only recount what is already loaded.
 */
export function HeatmapExplorer({ matchId, map, mapName, scope, shapes, recent, recentOurs, tradeSeconds }: HeatmapExplorerProps) {
  const t = useT();
  const { matches, players, focus } = scope;
  const named = shapes.cells.length + shapes.zones.length > 0;

  // ─── The address is the state ───────────────────────────
  const query = useSearchParams();
  const change = useCallback((patch: Record<string, string | null>, step: "push" | "replace" = "replace") => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    const search = next.toString();
    const url = window.location.pathname + (search && `?${search}`);
    if (step === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, []);
  const view = query.get("view") === "points" || (!named && query.get("view") !== "zones") ? "points" : "zones";
  const whoParam = query.get("who");
  const who: Who = whoParam === "rivals" ? "rivals" : whoParam === "all" && view === "points" ? "all" : "ours";
  const sideParam = query.get("side");
  const side: Side | null = sideParam === "CT" || sideParam === "T" ? sideParam : null;
  const player = query.get("player");
  const zone = view === "zones" ? query.get("zone") : null;
  const type: PointType = query.get("type") === "deaths" ? "deaths" : "kills";
  const level = query.get("floor") === "lower" ? "lower" : "upper";
  const picked = query.get("matches");
  const selected = useMemo(() => {
    const usable = matches.filter((m) => matchId !== undefined || m.side !== null).map((m) => m.id);
    const asked = new Set(picked?.split(","));
    const chosen = usable.filter((id) => asked.has(id));
    return new Set(chosen.length > 0 ? chosen : usable.slice(0, DEFAULT_MATCHES));
  }, [matches, matchId, picked]);
  const from = query.get("from");
  const cameFrom = matchId ?? (matches.some((m) => m.id === from) ? from : null);

  // ─── The kills ──────────────────────────────────────────
  const ids = [...selected].join(",");
  /** A picked match is read once: "all" is 100 matches, about 5 MB. */
  const loaded = useRef(new Map<string, HeatEvent[]>());
  const [events, setEvents] = useState<HeatEvent[] | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const wanted = ids.split(",").filter(Boolean);
    const missing = wanted.filter((id) => !loaded.current.has(id));
    const show = () => {
      setEvents(wanted.flatMap((id) => loaded.current.get(id) ?? []));
      setStatus("ready");
    };
    if (missing.length === 0) return show();
    const abort = new AbortController();
    setStatus("loading");
    fetch(matchId ? `/api/matches/${matchId}/heatmap` : `/api/heatmap?${new URLSearchParams({ map, matches: missing.join(",") })}`, { signal: abort.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { events: HeatEvent[] };
        const byMatch = new Map<string, HeatEvent[]>(missing.map((id) => [id, []]));
        for (const e of data.events) byMatch.get(e.match)?.push(e);
        for (const [id, list] of byMatch) loaded.current.set(id, list);
        show();
      })
      .catch(() => {
        if (!abort.signal.aborted) setStatus("failed");
      });
    return () => abort.abort();
  }, [ids, matchId, map, attempt]);

  // ─── What the filters leave ─────────────────────────────
  const teamOf = useMemo(() => {
    const flip = who === "rivals";
    return new Map(
      matches.flatMap((m): Array<[string, Side]> => (selected.has(m.id) && m.side ? [[m.id, flip === (m.side === "CT") ? "T" : "CT"]] : []))
    );
  }, [matches, selected, who]);
  const lineup = useMemo(
    () =>
      players
        .map((p) => ({ ...p, games: [...selected].filter((id) => (who === "all" ? p.team[id] : p.team[id] && p.team[id] === teamOf.get(id))).length }))
        .filter((p) => p.games > 0)
        .sort((a, b) => b.games - a.games || a.name.localeCompare(b.name)),
    [players, selected, teamOf, who]
  );
  const nameOf = useMemo(() => {
    const names = new Map(players.map((p) => [p.id, p.name]));
    return (id: string) => names.get(id) ?? "?";
  }, [players]);
  const activePlayer = lineup.some((p) => p.id === player) ? player : null;
  const filter = useMemo<HeatFilter>(() => ({ focus: teamOf, side, player: activePlayer }), [teamOf, side, activePlayer]);
  const balance = useMemo(() => zoneBalance(events ?? [], filter), [events, filter]);
  const regions = useMemo(() => shapes.regions && regionBalance(balance, shapes.regions), [balance, shapes.regions]);
  const detail = useMemo(() => (zone ? zoneDetail(events ?? [], filter, zone) : null), [events, filter, zone]);
  const verdict = detail && zoneVerdict(detail.wins, detail.losses, balance.mean);
  const byType = useMemo(() => {
    const of = (kind: PointType) => (view === "points" ? heatPoints(events ?? [], kind, { ...filter, focus: who === "all" ? null : filter.focus }) : []);
    return { kills: of("kills"), deaths: of("deaths") };
  }, [events, filter, view, who]);
  const points = byType[type];
  const counts = { kills: byType.kills.length, deaths: byType.deaths.length };
  const onType = (v: PointType) => change({ type: v === "deaths" ? v : null });

  // ─── What is pointed at ─────────────────────────────────
  const [hover, setHover] = useState<string | null>(null);
  const [shot, setShot] = useState<HeatEvent | null>(null);
  const [point, setPoint] = useState<HeatEvent | null>(null);
  const [single, setSingle] = useState(true);
  useEffect(() => {
    setShot(null);
    setPoint(null);
  }, [filter, zone, type, view]);

  const radar = useMapRadar(map, level);
  const scene = useZoneScene(map, level, radar, shapes);
  const layer = useMemo<ZoneMapLayer>(
    () =>
      view === "points"
        ? { kind: "points", points, type, single, picked: point }
        : detail && zone
          ? { kind: "zone", place: zone, detail, active: shot }
          : { kind: "balance", balance, regions: regions ?? [] },
    [view, points, type, single, point, detail, zone, shot, balance, regions]
  );
  const under = useMemo(() => {
    const names = new Set(zone ? scene?.under(zone) : []);
    return balance.zones.filter((z) => z.place !== null && names.has(z.place)).sort((a, b) => b.wins + b.losses - a.wins - a.losses);
  }, [scene, zone, balance]);
  const total = view === "points" ? points.length : balance.wins + balance.losses;
  const filtered = side !== null || activePlayer !== null;
  const hint = events === null ? (status === "failed" ? null : t("heatmaps.loading")) : null;

  const open = (place: string) => {
    setHover(null);
    // Back in the browser closes the position; another one opened from it replaces it.
    change({ zone: place }, zone ? "replace" : "push");
  };
  const close = () => change({ zone: null });
  // Everything the player set goes along; an address ignores what it has no use for.
  const scopeHref = (path: string, match: string | null) => {
    const next = new URLSearchParams(query.toString());
    if (match) next.set("from", match);
    else next.delete("from");
    return path + (next.size > 0 ? `?${next}` : "");
  };
  const clear = () => change({ side: null, player: null });

  // ─── Pieces ─────────────────────────────────────────────
  const share = total > 0 ? `${Math.round(winShare(balance.wins, balance.losses) * 100)}%` : "–";
  const headline = view === "zones" ? share : events ? `${counts.kills}–${counts.deaths}` : "–";
  const only = matchId ? matches[0] : null;
  // From the picked lineup's side, like every other number on the screen.
  const score = only && (who === "rivals" ? [only.score[1], only.score[0]] : only.score);
  // From a match we did not play in, "Last 3" is about somebody else: say whose.
  const switched = recentOurs && (only ? focus.mode === "lineups" : matches.find((m) => m.id === cameFrom)?.side === null);
  const recentLabel = switched ? (
    <>
      {/* The full label would cut the map's name on a phone. */}
      <span className="max-sm:hidden">{t(recent > 1 ? "heatmaps.ourLastMatches" : "heatmaps.ourLastOne", { n: recent })}</span>
      <span className="sm:hidden">{t("heatmaps.ourLastShort", { n: recent })}</span>
    </>
  ) : (
    t(recent > 1 ? "heatmaps.lastMatches" : "heatmaps.lastOne", { n: recent })
  );
  const [lineupA, lineupB] = focus.names ?? [t("heatmaps.ours"), t("heatmaps.rivals")];
  const whoOptions = [
    { value: "ours" as Who, label: <span className="max-w-40 truncate">{lineupA}</span> },
    { value: "rivals" as Who, label: <span className="max-w-40 truncate">{lineupB ?? t("heatmaps.rivals")}</span> },
    ...(view === "points" ? [{ value: "all" as Who, label: t("heatmaps.everyone") }] : []),
  ];
  const touch = "[&>button]:min-w-0 [&>button]:flex-auto [&>button]:pointer-coarse:min-h-11";

  const failed = status === "failed" && (
    <div role="alert" className="flex flex-wrap items-center gap-3 px-3 py-4 text-sm sm:px-5">
      <span className="text-[var(--mistake)]">{t("heatmaps.failed")}</span>
      <Button variant="secondary" size="sm" onClick={() => setAttempt((n) => n + 1)}>
        {t("heatmaps.retry")}
      </Button>
    </div>
  );
  const nothing = status !== "failed" && events !== null && total === 0 && (
    <div className="flex flex-wrap items-center gap-3 px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">
      {t("heatmaps.noDuels")}
      {filtered && (
        <Button variant="secondary" size="sm" onClick={clear}>
          {t("heatmaps.clear")}
        </Button>
      )}
    </div>
  );
  const busy = cn("transition-opacity", status === "loading" && events !== null && "opacity-60");
  const matchesPanel = !matchId && matches.length > 1 && (
    <HeatmapMatches matches={matches} selected={selected} ours={focus.mode === "ours"} onSelect={(ids) => change({ matches: ids && ids.join(",") })} />
  );

  const left =
    view === "points" ? (
      <div className={busy}>
        {failed || nothing}
        <HeatmapPoints type={type} onType={onType} counts={counts} points={points} single={single} onSingle={setSingle} picked={point} onPick={setPoint} nameOf={nameOf} />
        {matchesPanel}
      </div>
    ) : zone && detail && events ? (
      <div className={busy}>
        {failed}
        <ZoneDetail
          key={zone}
          place={zone}
          detail={detail}
          verdict={verdict}
          under={under}
          onPlace={open}
          nameOf={nameOf}
          matchLabel={
            matchId
              ? null
              : (id) => {
                  const m = matches.find((x) => x.id === id);
                  return m ? `${m.rival}, ${formatShortDate(m.date)}` : "";
                }
          }
          tradeSeconds={tradeSeconds}
          tradedEverywhere={`${balance.traded}/${balance.losses}`}
          active={shot}
          onActive={setShot}
          onShowMap={() => document.querySelector(`#panel-${MAP_PANEL.replace(".", "-")} canvas`)?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
          onBack={close}
        />
      </div>
    ) : (
      <div className={busy}>
        <Panel
          id={ZONES_PANEL}
          title={t("heatmaps.balance")}
          className="grow-0"
          summary={total > 0 && `${balance.wins}–${balance.losses}`}
          actions={<InfoPopover label={t("heatmaps.info")}>{t("heatmaps.balanceInfo", { n: MIN_DUELS, r: MIN_REGION_DUELS })}</InfoPopover>}
        >
          {failed ||
            nothing ||
            (!named ? (
              <p className="flex flex-wrap items-center gap-3 px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">
                {t("heatmaps.noNames")}
                <Link href={`/callouts?map=${map}`} className="font-semibold text-[var(--accent-hover)] hover:underline">
                  {t("heatmaps.drawZones")}
                </Link>
              </p>
            ) : events ? (
              <ZoneList balance={balance} regions={regions} hover={hover} onHover={setHover} onPlace={open} />
            ) : (
              <p role="status" className="px-3 py-4 text-sm text-[var(--text-tertiary)] sm:px-5">{t("heatmaps.loading")}</p>
            ))}
        </Panel>
        {matchesPanel}
      </div>
    );
  const leftPanels = [...(view === "points" ? [POINTS_PANEL] : zone ? DETAIL_PANELS : [ZONES_PANEL]), ...(matchesPanel && !zone ? [MATCHES_PANEL] : [])];

  return (
    <Studio>
      <StudioHeader
        title={
          <span className="flex items-center gap-2">
            <Link
              href="/heatmaps"
              aria-label={t("heatmaps.back")}
              className="-ml-2 grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-tertiary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-9"
            >
              <ChevronLeft className="h-5 w-5" />
            </Link>
            {/* The score drops to a second line, out of sight, where the map's name leaves no room for it. */}
            <span className="flex h-7 min-w-0 flex-1 flex-wrap items-center gap-x-2 overflow-hidden leading-7 sm:h-8 sm:leading-8">
              <span className="max-w-full truncate">{mapName}</span>
              {score && (
                <span className="font-mono text-base tabular-nums tracking-normal text-[var(--text-secondary)] sm:text-lg">
                  <span className={cn(focus.mode === "ours" && who !== "rivals" && score[0] > score[1] && "text-[var(--accent-2)]")}>{score[0]}</span>:{score[1]}
                </span>
              )}
            </span>
          </span>
        }
        center={
          <div className="flex items-center gap-2.5">
            <b className="font-mono text-[34px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[40px]">{headline}</b>
            {view === "zones" ? (
              <span className="text-[13px] leading-tight text-[var(--text-secondary)]">
                <span className="block font-semibold text-[var(--text-primary)]">{t(activePlayer ? "heatmaps.playerAverage" : "heatmaps.teamAverage")}</span>
                {t("heatmaps.wonDuels")}{" "}
                {events && (
                  <span className="font-mono tabular-nums text-[var(--text-primary)]">
                    {balance.wins}–{balance.losses}
                  </span>
                )}
              </span>
            ) : (
              <span className="flex items-center gap-1 text-[13px] font-semibold text-[var(--text-primary)]">
                {t("heatmaps.killsDeaths")}
                <InfoPopover label={t("heatmaps.info")}>
                  {t("heatmaps.pointsInfo")}
                  {who !== "all" && ` ${t("heatmaps.pointsDuels", { duels: `${balance.wins}–${balance.losses}` })}`}
                </InfoPopover>
              </span>
            )}
          </div>
        }
        meta={
          cameFrom &&
          recent > 0 && (
            <ScopeLinks
              label={t("heatmaps.scope")}
              items={[
                { href: scopeHref(`/heatmaps/${cameFrom}`, null), label: t("heatmaps.thisMatch"), active: matchId !== undefined },
                { href: scopeHref(`/heatmaps/map/${map}`, cameFrom), label: recentLabel, active: matchId === undefined },
              ]}
            />
          )
        }
      />

      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2 sm:px-5">
        <Segmented<Who>
          label={t("heatmaps.who")}
          value={who}
          onChange={(v) => change({ who: v === "ours" ? null : v, player: null })}
          options={whoOptions}
          className={cn("min-w-0 max-sm:w-full", touch)}
        />
        <Segmented<Side | "all">
          label={t("heatmaps.side")}
          value={side ?? "all"}
          onChange={(v) => change({ side: v === "all" ? null : v })}
          className={touch}
          options={[
            { value: "all", label: t("heatmaps.bothSides") },
            { value: "CT", label: "CT", tone: "ct" },
            { value: "T", label: "T", tone: "t" },
          ]}
        />
        <div className="min-w-0 flex-1 sm:max-w-56">
          <ToolSelect value={activePlayer ?? ""} onChange={(e) => change({ player: e.target.value || null })} aria-label={t("heatmaps.player")}>
            <option value="">{t("heatmaps.allPlayers")}</option>
            {lineup.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </ToolSelect>
        </div>
      </div>

      <StudioColumns
        // On a phone the map comes first, the numbers under it.
        className="[&>*:last-child]:order-first @[60rem]/studio:[&>*:last-child]:order-none"
        left={{ panels: leftPanels, content: left }}
        right={{
          panels: [MAP_PANEL],
          content: (
            <Panel
              id={MAP_PANEL}
              title={t("heatmaps.map")}
              actions={
                <div className="ml-auto flex min-w-0 items-center gap-2 py-1">
                  {radar.mode === "switch" && (
                    <Segmented
                      size="sm"
                      label={t("heatmaps.floor")}
                      value={level}
                      onChange={(v) => change({ floor: v === "lower" ? v : null })}
                      className={touch}
                      options={[
                        { value: "upper", label: t("calloutMap.upper") },
                        { value: "lower", label: t("calloutMap.lower") },
                      ]}
                    />
                  )}
                  <Segmented<"zones" | "points">
                    size="sm"
                    label={t("heatmaps.view")}
                    value={view}
                    onChange={(v) => change({ view: v === "points" ? v : named ? null : "zones", zone: null, ...(v === "zones" && who === "all" && { who: null }) })}
                    className={touch}
                    options={[
                      { value: "zones", label: t("heatmaps.zones") },
                      { value: "points", label: t("heatmaps.points") },
                    ]}
                  />
                </div>
              }
            >
              {/* One column only: next to the list it would say the same twice. A tap is answered in the same line. */}
              {zone && detail && events ? (
                <OpenedZone place={zone} wins={detail.wins} losses={detail.losses} verdict={verdict} onClose={close} />
              ) : (
                view === "zones" && regions && <ZoneRegionStrip regions={regions} className="@[60rem]/studio:hidden" />
              )}
              {view === "points" && (
                // A tap is answered here, over the switch: the map stays still.
                <div className="relative border-b border-[var(--border)] px-3 py-2 sm:px-5 @[60rem]/studio:hidden">
                  <PointTypes type={type} onType={onType} counts={counts} className={cn(point && "invisible")} />
                  {point && <PickedPoint event={point} type={type} nameOf={nameOf} onClose={() => setPoint(null)} className="absolute inset-0 bg-[var(--accent-muted)] pl-3 sm:pl-5" />}
                </div>
              )}
              <ZoneMap
                mapName={mapName}
                radar={radar}
                level={level}
                scene={scene}
                layer={layer}
                hover={hover}
                onHover={setHover}
                onPlace={open}
                onPoint={setPoint}
                hint={hint}
                label={t("heatmaps.mapLabel", { map: mapName, view: zone ?? t(view === "points" ? (type === "kills" ? "heatmaps.kills" : "heatmaps.deaths") : "heatmaps.balance") })}
              />
            </Panel>
          ),
        }}
      />
    </Studio>
  );
}

/** "Strefa A 33% 5–10 ✕": the opened position over the map, where its numbers are far below. */
function OpenedZone({ place, wins, losses, verdict, onClose }: { place: string; wins: number; losses: number; verdict: ZoneVerdict; onClose: () => void }) {
  const t = useT();
  const share = balanceText(wins, losses);
  return (
    <div role="status" className={cn(MAP_LINE, "flex min-w-0 items-center bg-[var(--accent-muted)] pl-3 text-sm sm:pl-5 @[60rem]/studio:hidden")}>
      <span className="truncate font-display font-semibold">{t("heatmaps.zone", { name: place })}</span>
      <span className={cn("ml-2 shrink-0 font-mono font-semibold tabular-nums", verdict && VERDICT_TEXT[verdict])}>{share}</span>
      {share.endsWith("%") && (
        <span className="ml-2 shrink-0 font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">
          {wins}–{losses}
        </span>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label={t("heatmaps.closeZone", { zone: place })}
        className="ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

/** "This match" and "Last 10": two addresses of one screen. */
function ScopeLinks({ items, label }: { label: string; items: Array<{ href: string; label: React.ReactNode; active: boolean }> }) {
  return (
    <nav aria-label={label} className="flex gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-1">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? "page" : undefined}
          className={cn(
            "flex h-8 items-center whitespace-nowrap rounded-md px-2 text-[13px] font-semibold transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11",
            i.active ? "bg-[var(--accent-muted)] text-[var(--accent-hover)]" : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
