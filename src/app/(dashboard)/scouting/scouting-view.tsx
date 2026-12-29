"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AlertCircle, ExternalLink, Loader2, RefreshCw, Search, Upload } from "lucide-react";
import { Panel, Studio, StudioColumns, StudioHeader, usePanel } from "@/components/studio";
import { Badge, Button, InfoPopover, Input } from "@/components/ui";
import { MapThumb } from "@/components/match";
import { Segmented } from "@/components/tools/segmented";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { mapIsOpen, roomIsOver, type Faction, type ScoutReport, type ScoutTeam } from "@/lib/scouting/analysis";
import type { GroundAnswer } from "@/lib/scouting/ground";
import { chooseMaps, findParties, lobbyElo, matchPlan, playersOnMap, type PlanItem } from "@/lib/scouting/insights";
import { FaceOff } from "./face-off";
import { MapChoiceList } from "./map-choice";
import { MatchPlan, type MapView } from "./match-plan";
import { Roster } from "./roster";
import { SaveRival } from "./save-rival";

// The map code is only needed once there is something to draw.
const GroundPanel = dynamic(() => import("./ground-map").then((m) => m.GroundPanel), { ssr: false });

const POLL_MS = 20_000;
const MAX_POLLS = 15;
const STATUSES = ["VOTING", "CONFIGURING", "READY", "ONGOING", "FINISHED", "CANCELLED"] as const;

/** Paste a room link → what to do in this match, on the picked map or on any map still in the veto. */
export function ScoutingView({ initialRoom, initialSide }: { initialRoom: string; initialSide: Faction | null }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [input, setInput] = useState(initialRoom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<ScoutReport | null>(null);
  const [mine, setMine] = useState<Faction | null>(null);
  /** The link field gives its place to the result; "Other lobby" brings it back. */
  const [asking, setAsking] = useState(true);
  const started = useRef(false);
  const latest = useRef(0);
  const loading = useRef(false);
  const sameRoom = useRef<string | null>(null);

  const scout = useCallback(
    async (room: string, quiet = false) => {
      // The background refresh never competes with a link the player just pasted.
      if (!room.trim() || (quiet && loading.current)) return;
      started.current = true;
      const request = ++latest.current;
      if (!quiet) {
        loading.current = true;
        setBusy(true);
        setError("");
      }
      try {
        const res = await fetch("/api/scouting", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ room }),
        });
        const data = (await res.json().catch(() => null)) as (ScoutReport & { error?: string }) | null;
        if (request !== latest.current) return; // a newer link was pasted meanwhile
        if (!res.ok || !data || data.error) {
          if (!quiet) setError(data?.error ?? t("scouting.failed"));
          return;
        }
        setReport(data);
        if (!quiet) setAsking(false);
        // A refresh keeps the side picked by hand.
        const known = sameRoom.current === data.matchId;
        sameRoom.current = data.matchId;
        setMine((side) => (known && side ? side : (data.matchId === initialRoom ? initialSide : null) ?? data.myFaction));
      } catch {
        if (!quiet && request === latest.current) setError(t("scouting.offline"));
      } finally {
        if (request === latest.current) {
          loading.current = false;
          setBusy(false);
        }
      }
    },
    [initialRoom, initialSide, t]
  );

  // Leaving the screen drops the answer still on its way: it must not bring the player back here.
  useEffect(() => {
    const requests = latest;
    return () => {
      requests.current++;
      started.current = false;
    };
  }, []);

  // The address keeps the lobby, and the side when it was picked by hand.
  const room = report?.matchId;
  const picked = mine !== report?.myFaction ? mine : null;
  useEffect(() => {
    if (room) router.replace(`${pathname}?${new URLSearchParams({ room, ...(picked && { side: picked }) })}`, { scroll: false });
  }, [room, picked, pathname, router]);

  // A shared /scouting?room=… link scouts straight away.
  useEffect(() => {
    if (initialRoom && !started.current) {
      void scout(initialRoom);
    }
  }, [initialRoom, scout]);

  // The map is picked while the page is open: ask again until it is known.
  const waiting = report !== null && !report.pickedMap && !roomIsOver(report);
  const waitingFor = waiting ? report.matchId : null;
  useEffect(() => {
    if (!waitingFor) return;
    let left = MAX_POLLS;
    const timer = setInterval(() => {
      if (document.hidden) return;
      if (left-- <= 0) return clearInterval(timer);
      void scout(waitingFor, true);
    }, POLL_MS);
    // The veto happens on FACEIT: coming back from it is when the answer is wanted.
    const back = () => {
      if (!document.hidden) void scout(waitingFor, true);
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [waitingFor, scout]);

  return (
    <Studio>
      <StudioHeader
        title="Scouting"
        meta={
          report && (
            <RoomFacts
              report={report}
              refreshing={busy}
              onRefresh={() => void scout(report.matchId)}
              onOther={() => {
                setInput("");
                setAsking(true);
              }}
              asking={asking}
            />
          )
        }
      />
      <div className={cn("border-b border-[var(--border)] px-3 py-3 sm:px-5", !asking && !error && "hidden")}>
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            void scout(input);
          }}
        >
          <label htmlFor="room" className="sr-only">
            {t("scouting.roomLabel")}
          </label>
          <Input
            id="room"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="https://www.faceit.com/pl/cs2/room/1-…"
            autoComplete="off"
            spellCheck={false}
            inputMode="url"
          />
          <Button type="submit" variant="cta" disabled={busy || !input.trim()} className="shrink-0">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
            {t(busy ? "scouting.scouting" : "scouting.scout")}
          </Button>
        </form>
        {error && (
          <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-[var(--mistake)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
      </div>
      {!report && !busy && <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("scouting.empty")}</p>}
      {!report && busy && <Counting />}
      {report && (
        <div className={cn("transition-opacity", busy && "opacity-60")}>
          <Sides report={report} mine={mine} onMine={setMine} />
          {mine && <SideReport key={`${report.matchId}:${mine}`} report={report} mine={mine} />}
        </div>
      )}
    </Studio>
  );
}

function RoomFacts({ report, refreshing, onRefresh, onOther, asking }: { report: ScoutReport; refreshing: boolean; onRefresh: () => void; onOther: () => void; asking: boolean }) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      {report.faceitUrl && (
        <a
          href={report.faceitUrl.replace("{lang}", locale)}
          target="_blank"
          rel="noreferrer"
          aria-label={t("scouting.room")}
          className="inline-flex min-h-11 items-center gap-1.5 text-[var(--accent-hover)] hover:underline md:min-h-0"
        >
          FACEIT
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
      )}
      {!asking && (
        <Button variant="secondary" size="sm" onClick={onOther} aria-label={t("scouting.other")} className="max-sm:w-11 max-sm:px-0">
          <Search className="h-4 w-4 sm:hidden" aria-hidden />
          <span className="max-sm:hidden">{t("scouting.other")}</span>
        </Button>
      )}
      <Button variant="ghost" size="icon" onClick={onRefresh} disabled={refreshing} aria-label={t("scouting.refresh")} title={t("scouting.refresh")}>
        <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} aria-hidden />
      </Button>
    </>
  );
}

/** Both teams (tap yours) and the picked map. */
function Sides({ report, mine, onMine }: { report: ScoutReport; mine: Faction | null; onMine: (f: Faction) => void }) {
  const t = useT();
  // The map can be known a moment before FACEIT moves the room on.
  const status = STATUSES.find((s) => s === report.status && !(s === "VOTING" && report.pickedMap));
  const players = report.teams.flatMap((x) => x.players);
  const failed = players.filter((p) => p.failed);
  const missing = players.filter((p) => !p.hasStats && !p.failed);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-[var(--border)] px-3 py-3 sm:px-5">
      {report.pickedMap && (
        <div className="flex items-center gap-3 font-display text-2xl font-bold text-[var(--text-primary)]">
          <MapThumb map={report.pickedMap} size="md" />
          {mapDisplayName(report.pickedMap)}
        </div>
      )}
      <Badge variant={report.status === "FINISHED" ? "neutral" : "default"}>{t(status ? `scouting.status.${status}` : mapIsOpen(report) ? "scouting.status.waiting" : "scouting.status.CANCELLED")}</Badge>
      <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className={mine ? "text-xs text-[var(--text-tertiary)]" : "basis-full text-base font-semibold text-[var(--text-primary)]"}>{t(mine ? "scouting.yourSide" : "scouting.pickSide")}</span>
        <div role="radiogroup" aria-label={t("scouting.yourSide")} className="grid min-w-0 max-w-md flex-1 basis-64 grid-cols-2 gap-1.5">
          {report.teams.map((team) => (
            <button
              key={team.faction}
              type="button"
              role="radio"
              aria-checked={team.faction === mine}
              onClick={() => onMine(team.faction)}
              className={cn(
                "min-h-11 min-w-0 rounded-lg border px-3 py-1 text-left text-sm font-semibold transition-colors",
                team.faction === mine
                  ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
                  : mine
                    ? "border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)]"
                    : "border-[var(--accent)] text-[var(--text-primary)] hover:bg-[var(--accent-muted)]"
              )}
            >
              <span className="block truncate">{team.name}</span>
              {team.avgElo !== null && <span className="block font-mono text-xs font-normal">{team.avgElo} ELO</span>}
              {!mine && <span className="block text-[13px] font-normal text-[var(--text-secondary)]">{team.players.map((p) => p.nickname).join(", ")}</span>}
            </button>
          ))}
        </div>
      </div>
      {failed.length > 0 && (
        <p className="basis-full break-words text-xs text-[var(--warning)]">
          {t("scouting.failedPlayers", { names: failed.map((p) => p.nickname).join(", ") })}
        </p>
      )}
      {missing.length > 0 && (
        <p className="basis-full break-words text-xs text-[var(--warning)]">
          {t("scouting.noStats", { names: missing.map((p) => p.nickname).join(", ") })}
        </p>
      )}
    </div>
  );
}

/** Everything that depends on which team is ours. */
function SideReport({ report, mine }: { report: ScoutReport; mine: Faction }) {
  const t = useT();
  const us = report.teams.find((x) => x.faction === mine)!;
  const them = report.teams.find((x) => x.faction !== mine)!;
  const choice = useMemo(() => chooseMaps(us, them), [us, them]);
  const [selected, setSelected] = useState<string | null>(null);
  const wanted =
    report.pickedMap ?? selected ?? choice.rows.find((r) => r.map !== choice.ban)?.map ?? report.mapPool[0];

  // The last map stays on screen until the duels of the next one are counted: nothing jumps.
  const { groundOf, tooFew, unlinked } = useGround(wanted, us, report.fetchedAt);
  const [shown, setShown] = useState(wanted);
  if (shown !== wanted && groundOf(wanted) !== undefined) setShown(wanted);
  const map = shown;
  const ground = groundOf(map);
  const { ours, theirs, plan, parties } = useMemo(() => {
    const elo = lobbyElo(report.teams);
    const ours = playersOnMap(us, map, elo);
    const theirs = playersOnMap(them, map, elo, report.demos);
    const duels = (side: "CT" | "T") => ({ mean: ground!.sides[side].balance.mean, regions: ground!.sides[side].regions });
    const own = ground ? { players: ground.by, sides: { CT: duels("CT"), T: duels("T") }, regions: ground.shapes.regions ?? {}, spots: ground.shapes.spots } : null;
    return {
      ours,
      theirs,
      plan: matchPlan(ours, theirs, own),
      parties: { ours: findParties(us), theirs: findParties(them) },
    };
  }, [report, us, them, map, ground]);
  // A line of the plan shows its picture; on a phone the map is further down.
  const [view, setView] = useState<MapView | null>(null);
  const [opened, setOpened] = useState<PlanItem["kind"] | null>(null);
  const mapBox = useRef<HTMLDivElement>(null);
  const mapPanel = usePanel("scouting.map");
  const show = (next: MapView, item: PlanItem) => {
    setView(next);
    setOpened(item.kind);
    mapPanel.show();
    mapBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const [roster, setRoster] = useState<"them" | "us">("them");
  const name = mapDisplayName(map);
  const hasMap = Boolean(ground) || theirs.some((p) => p.demo?.ctSpot?.at);
  // The players sit next to the map when there is one, so both fit on one screen.
  // Duels that came after the plan was shown add the map under what is already there.
  const ready = ground !== undefined;
  const [layout, setLayout] = useState({ map, beside: hasMap, ready });
  if (layout.map !== map || (!layout.ready && (ready || layout.beside !== hasMap))) setLayout({ map, beside: hasMap, ready });
  const veto = mapIsOpen(report);

  const maps = !report.pickedMap && (
    <Panel
      id="scouting.maps"
      title={t("scouting.maps")}
      className="grow-0"
      summary={veto && choice.ban && t("scouting.banMap", { map: mapDisplayName(choice.ban) })}
      actions={<InfoPopover label={t("scouting.how")}>{t("scouting.howMaps", { total: choice.total })}</InfoPopover>}
    >
      <MapChoiceList choice={choice} veto={veto} selected={wanted} onSelect={setSelected} />
    </Panel>
  );
  const playersPanel = (
    <Panel
      id="scouting.players"
      title={t("scouting.players")}
      className="@max-[60rem]/studio:order-1"
      summary={theirs[0]?.player.nickname}
      actions={
        <>
          <InfoPopover label={t("scouting.how")}>{t("scouting.howPlayers")}</InfoPopover>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2 py-1">
            <SaveRival key={them.faction} them={them} teams={report.rivalTeams} saved={report.savedRivals.find((r) => r.faction === them.faction) ?? null} />
            <Segmented
              size="sm"
              label={t("scouting.players")}
              value={roster}
              onChange={setRoster}
              className="[&>button]:pointer-coarse:min-h-11"
              options={[
                { value: "them", label: t("scouting.them") },
                { value: "us", label: t("scouting.us") },
              ]}
            />
          </div>
        </>
      }
    >
      {roster === "them" ? <Roster kdShown={!layout.beside} players={theirs} parties={parties.theirs} /> : <Roster kdShown={!layout.beside} players={ours} parties={parties.ours} own />}
    </Panel>
  );
  if (ground === undefined) return <Counting>{maps}</Counting>;

  return (
    <StudioColumns
      // One column on a phone: the map comes right after the plan, the players below it.
      className="@max-[60rem]/studio:[&>div]:contents"
      left={{
        panels: [...(maps ? ["scouting.maps"] : []), "scouting.plan", layout.beside ? "scouting.players" : "scouting.kd"],
        content: (
          <>
            {maps}
            <Panel id="scouting.plan" title={t("scouting.plan", { map: name })} summary={plan[0] && ("site" in plan[0] ? `${plan[0].kind === "site" ? "T" : "CT"}: ${plan[0].site}` : "name" in plan[0] ? plan[0].name : "players" in plan[0] ? plan[0].players[0].name : t("scouting.do.noAwp"))} className={cn("grow-0 transition-opacity", shown !== wanted && "opacity-60")} actions={<InfoPopover label={t("scouting.how")}>{t("scouting.howPlan")}{ground && ` ${t("scouting.howPlanOwn", { names: ground.players.join(", "), n: ground.matches })}`}</InfoPopover>}>
              <MatchPlan opened={opened} onShow={hasMap ? show : null} plan={plan} known={theirs.filter((p) => p.matches !== null && p.threat !== null).length >= 3} />
              {tooFew(map) && (
                <Link href={unlinked(map) ? "/settings" : "/upload"} className="flex min-h-11 items-center gap-2 border-t border-[var(--divider)] px-3 py-2 text-[13px] text-[var(--accent-hover)] hover:underline sm:px-5">
                  <Upload className="h-4 w-4 shrink-0" aria-hidden />
                  {unlinked(map) ? t("scouting.linkSteam") : t("scouting.addDemos", { map: name })}
                </Link>
              )}
            </Panel>
            {layout.beside ? (
              playersPanel
            ) : (
              <Panel id="scouting.kd" title={t("scouting.faceOff", { map: name })} className="grow-0">
                <FaceOff ours={ours} theirs={theirs} />
              </Panel>
            )}
          </>
        ),
      }}
      right={{
        panels: layout.beside ? ["scouting.map"] : ["scouting.players", ...(hasMap ? ["scouting.map"] : [])],
        content: (
          <>
            {!layout.beside && playersPanel}
            {hasMap && (
              <div ref={mapBox} className="scroll-mt-16">
                <GroundPanel map={map} ground={ground ?? null} them={theirs} marked={plan.flatMap((p) => (p.kind === opened && "name" in p ? [p.name] : []))[0] ?? null} picked={view} onPick={(next) => {
                    setView(next);
                    setOpened(null);
                  }} />
              </div>
            )}
          </>
        ),
      }}
    />
  );
}

/** The short wait for our duels, before anything is laid out. */
function Counting({ children }: { children?: React.ReactNode }) {
  const t = useT();
  return (
    <>
      {children}
      <div role="status" aria-label={t("scouting.counting")} className="space-y-6 px-3 py-5 sm:px-5">
        {["60%", "75%", "50%"].map((width) => (
          <div key={width} className="h-9 max-w-xl animate-pulse rounded-md bg-[var(--surface-2)]" style={{ width }} />
        ))}
      </div>
    </>
  );
}

/** The duels are an extra: after this the plan shows up without them, and they join when they come. */
const GROUND_WAIT_MS = 1500;

/**
 * Our lineup's duels per map: undefined while the plan waits for them, null
 * when there are too few or the server didn't answer. A failed read is tried
 * again when the lobby is refreshed (`refreshed`).
 */
function useGround(map: string, us: ScoutTeam, refreshed: string) {
  const ids = us.players.flatMap((p) => p.steamId ?? []).join(",");
  const [known, setKnown] = useState<Record<string, GroundAnswer & { failedAt?: string }>>({});
  const have = known[map];
  const missing = ids !== "" && (!have || (have.failedAt !== undefined && have.failedAt !== refreshed));
  useEffect(() => {
    if (!missing) return;
    const abort = new AbortController();
    const settle = (answer: GroundAnswer & { failedAt?: string }) => {
      if (!abort.signal.aborted) setKnown((all) => ({ ...all, [map]: answer }));
    };
    const load = async () => {
      const res = await fetch(`/api/scouting/ground?${new URLSearchParams({ map, players: ids })}`, { signal: abort.signal });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as GroundAnswer;
    };
    load().then(settle, () => settle({ ground: null, failedAt: refreshed }));
    return () => abort.abort();
  }, [missing, map, ids, refreshed]);

  const [late, setLate] = useState<string | null>(null);
  useEffect(() => {
    if (!missing) return;
    const timer = setTimeout(() => setLate(map), GROUND_WAIT_MS);
    return () => clearTimeout(timer);
  }, [missing, map]);
  return {
    groundOf: (m: string) => (ids === "" || late === m ? (known[m]?.ground ?? null) : known[m]?.ground),
    /** The server counted and there aren't enough: not a failed or late answer. */
    tooFew: (m: string) => known[m] !== undefined && known[m].ground === null && known[m].failedAt === undefined,
    unlinked: (m: string) => known[m]?.unlinked === true,
  };
}
