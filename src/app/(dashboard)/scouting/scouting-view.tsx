"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AlertCircle, ExternalLink, Loader2, RefreshCw, Search } from "lucide-react";
import { Panel, Studio, StudioColumns, StudioHeader } from "@/components/studio";
import { Badge, Button, InfoPopover, Input } from "@/components/ui";
import { MapThumb } from "@/components/match";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import type { Faction, ScoutReport } from "@/lib/scouting/analysis";
import { chooseMaps, findParties, lobbyElo, matchPlan, playersOnMap } from "@/lib/scouting/insights";
import { MapChoiceList } from "./map-choice";
import { MatchPlan, PlayersOnMap } from "./match-plan";
import { SaveRival } from "./save-rival";

const POLL_MS = 20_000;
const MAX_POLLS = 15;
const STATUSES = ["VOTING", "CONFIGURING", "READY", "ONGOING", "FINISHED", "CANCELLED"] as const;

/** Paste a room link → what to do in this match, on the picked map or on any map still in the veto. */
export function ScoutingView({ initialRoom }: { initialRoom: string }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const [input, setInput] = useState(initialRoom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<ScoutReport | null>(null);
  const [mine, setMine] = useState<Faction | null>(null);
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
        // A refresh keeps the side picked by hand.
        const known = sameRoom.current === data.matchId;
        sameRoom.current = data.matchId;
        setMine((side) => (known && side ? side : data.myFaction));
        router.replace(`${pathname}?room=${encodeURIComponent(data.matchId)}`, { scroll: false });
      } catch {
        if (!quiet && request === latest.current) setError(t("scouting.offline"));
      } finally {
        if (request === latest.current) {
          loading.current = false;
          setBusy(false);
        }
      }
    },
    [pathname, router, t]
  );

  // A shared /scouting?room=… link scouts straight away.
  useEffect(() => {
    if (initialRoom && !started.current) {
      void scout(initialRoom);
    }
  }, [initialRoom, scout]);

  // The map is picked while the page is open: ask again until it is known.
  const waiting = report !== null && !report.pickedMap && (report.status === "VOTING" || report.status === "CONFIGURING");
  const waitingFor = waiting ? report.matchId : null;
  useEffect(() => {
    if (!waitingFor) return;
    let left = MAX_POLLS;
    const timer = setInterval(() => {
      if (document.hidden) return;
      if (left-- <= 0) return clearInterval(timer);
      void scout(waitingFor, true);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [waitingFor, scout]);

  return (
    <Studio>
      <StudioHeader
        title="Scouting"
        meta={report && <RoomFacts report={report} refreshing={busy} onRefresh={() => void scout(report.matchId)} />}
      />
      <div className="border-b border-[var(--border)] px-3 py-3 sm:px-5">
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
      {report && (
        <div className={cn("transition-opacity", busy && "opacity-60")}>
          <Sides report={report} mine={mine} onMine={setMine} />
          {mine && <SideReport key={`${report.matchId}:${mine}`} report={report} mine={mine} />}
        </div>
      )}
    </Studio>
  );
}

function RoomFacts({ report, refreshing, onRefresh }: { report: ScoutReport; refreshing: boolean; onRefresh: () => void }) {
  const t = useT();
  const status = STATUSES.find((s) => s === report.status);
  return (
    <>
      <Badge variant={report.status === "FINISHED" ? "neutral" : "default"}>
        {status ? t(`scouting.status.${status}`) : report.status}
      </Badge>
      {report.faceitUrl && (
        <a
          href={report.faceitUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={t("scouting.room")}
          className="inline-flex min-h-11 items-center gap-1.5 text-[var(--accent-hover)] hover:underline md:min-h-0"
        >
          FACEIT
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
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
      <div className="flex min-w-0 flex-1 basis-72 flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-xs text-[var(--text-tertiary)]">{t(mine ? "scouting.yourSide" : "scouting.pickSide")}</span>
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
                  : "border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)]"
              )}
            >
              <span className="block truncate">{team.name}</span>
              {team.avgElo !== null && <span className="block font-mono text-xs font-normal">{team.avgElo} ELO</span>}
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
  const map =
    report.pickedMap ?? selected ?? choice.rows.find((r) => r.map !== choice.ban)?.map ?? report.mapPool[0];

  const { ours, theirs, plan } = useMemo(() => {
    const elo = lobbyElo(report.teams);
    const ours = playersOnMap(us, map, elo);
    const theirs = playersOnMap(them, map, elo, report.demos);
    return { ours, theirs, plan: matchPlan(ours, theirs, findParties(them)) };
  }, [report, us, them, map]);
  const name = mapDisplayName(map);

  const mapsPanel = (
    <Panel
      key="maps"
      id="scouting.maps"
      title={t("scouting.maps")}
      summary={choice.ban && `${t("scouting.ban")}: ${mapDisplayName(choice.ban)}`}
      actions={<InfoPopover label={t("scouting.how")}>{t("scouting.howMaps", { total: choice.total })}</InfoPopover>}
    >
      <MapChoiceList choice={choice} selected={map} onSelect={setSelected} />
    </Panel>
  );
  const planPanel = (
    <Panel key="plan" id="scouting.plan" title={t("scouting.plan", { map: name })} summary={plan.length}>
      <MatchPlan plan={plan} />
    </Panel>
  );

  const oursPanel = (
    <Panel key="us" id="scouting.us" title={t("scouting.yourTeam")} summary={us.avgElo}>
      <PlayersOnMap players={ours} own />
    </Panel>
  );

  return (
    <StudioColumns
      left={
        report.pickedMap
          ? { panels: ["scouting.plan"], content: planPanel }
          : { panels: ["scouting.maps", "scouting.plan"], content: [mapsPanel, planPanel] }
      }
      right={{
        panels: ["scouting.them", "scouting.us"],
        content: (
          <>
            <Panel
              id="scouting.them"
              title={t("scouting.opponents")}
              summary={them.avgElo}
              actions={
                <>
                  <InfoPopover label={t("scouting.how")}>{t("scouting.howPlayers")}</InfoPopover>
                  <span className="ml-auto py-1.5">
                    <SaveRival them={them} teams={report.rivalTeams} />
                  </span>
                </>
              }
            >
              <PlayersOnMap players={theirs} />
            </Panel>
            {oursPanel}
          </>
        ),
      }}
    />
  );
}
