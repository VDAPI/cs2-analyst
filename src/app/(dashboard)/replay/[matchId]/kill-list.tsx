"use client";

import { useEffect, useMemo, useRef } from "react";
import { Bomb, ChevronDown, Crosshair, ShieldCheck } from "lucide-react";
import { goBefore } from "@/components/replay/timeline/aim";
import { useT } from "@/lib/i18n/client";
import { clockAt, plantAt } from "@/lib/replay/clock";
import { deathKey, lastKillIndex, type Alive, type RoundKill } from "@/lib/replay/round-state";
import type { Side } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { useReplayScreen } from "./replay-context";
import { killFeed, type FeedEvent } from "./kill-feed";
import { focusRing, sideText } from "./styles";
import { usePanel } from "./use-panels";
import { weaponName } from "./weapon-name";

const NO_KILLS: RoundKill[] = [];
const NO_EVENTS: FeedEvent[] = [];

/** Kills up to the playhead. */
export function useVisibleKills(): RoundKill[] {
  const { state } = useReplayScreen();
  const kills = state?.kills ?? NO_KILLS;
  const count = useReplayPlayer((s) => lastKillIndex(kills, s.tick) + 1);
  return kills.slice(0, count);
}

/** Kills and the bomb up to the playhead. */
function useVisibleEvents(): FeedEvent[] {
  const { state } = useReplayScreen();
  const bombs = useReplayPlayer((s) => s.round?.bombEvents);
  const events = useMemo(() => (state && bombs ? killFeed(state.kills, bombs, state.end) : NO_EVENTS), [state, bombs]);
  const count = useReplayPlayer((s) => events.findLastIndex((e) => e.tick <= s.tick) + 1);
  return events.slice(0, count);
}

/** Side panel section: header that folds the list. */
export function KillsSection() {
  const t = useT();
  const [open, toggle] = usePanel("kills");
  const kills = useVisibleKills();
  return (
    <section className="flex min-h-0 flex-col">
      <button type="button" onClick={toggle} aria-expanded={open} className={cn("group flex h-9 shrink-0 items-center gap-2 rounded-lg px-1.5", focusRing)}>
        <span className="label-overline text-[var(--text-tertiary)]">{t("replay2d.player.kills")}</span>
        <ChevronDown className={cn("h-4 w-4 text-[var(--text-tertiary)] opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100", !open && "-rotate-90 opacity-100")} aria-hidden />
        <span className="ml-auto font-mono text-xs text-[var(--text-tertiary)]">{kills.length}</span>
      </button>
      {open && <KillList />}
    </section>
  );
}

export function KillList() {
  const t = useT();
  const events = useVisibleEvents();
  const { state } = useReplayScreen();
  const list = useRef<HTMLOListElement>(null);
  // The newest one stays in sight.
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [events.length]);

  if (events.length === 0) return <p className="px-1.5 py-2 text-[13px] text-[var(--text-tertiary)]">{t("replay2d.player.noKills")}</p>;
  return (
    <ol ref={list} className="min-h-0 flex-1 overflow-y-auto">
      {events.map((e, i) => {
        const last = i === events.length - 1;
        return e.kind === "bomb" ? (
          <li key={e.type}>
            <BombRow event={e} last={last} />
          </li>
        ) : (
          <li key={`${e.tick}-${e.kill.victimSteamId}`}>
            <KillRow kill={e.kill} last={last} mistake={state?.critical.get(e.kill.victimSteamId)?.label ?? null} />
          </li>
        );
      })}
    </ol>
  );
}

const rowClass = (last: boolean) =>
  cn("w-full rounded-lg px-1.5 text-left text-[13px] transition-colors", focusRing, last ? "bg-[var(--surface-3)]" : "hover:bg-[var(--surface-2)]");
const LINE = "flex h-9 items-center gap-2 max-lg:h-11";

/** The game's clock at a tick; gold once it counts down the bomb, like the big one. */
function EventClock({ tick, last }: { tick: number; last: boolean }) {
  const clock = useReplayPlayer((s) => (s.round ? clockAt(s.round, tick) : ""));
  const planted = useReplayPlayer((s) => s.round != null && plantAt(s.round.bombEvents, tick) !== null);
  return (
    <span className={cn("shrink-0 font-mono", planted ? "text-[var(--t-gold)]" : last ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>{clock}</span>
  );
}

function BombRow({ event, last }: { event: Extract<FeedEvent, { kind: "bomb" }>; last: boolean }) {
  const t = useT();
  const defused = event.type === "DEFUSED";
  const Icon = defused ? ShieldCheck : Bomb;
  return (
    <button type="button" onClick={() => goBefore({ tick: event.tick, key: event.type === "PLANTED" ? "plant" : event.type })} className={rowClass(last)}>
      <span className={LINE}>
        <EventClock tick={event.tick} last={last} />
        <span className={cn("flex min-w-0 items-center gap-1.5 font-medium", sideText[defused ? "CT" : "T"])}>
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {event.type === "PLANTED" ? t("replay2d.player.planted", { site: event.site ?? "" }) : t(defused ? "replay2d.player.defused" : "replay2d.player.exploded")}
        </span>
      </span>
    </button>
  );
}

function KillRow({ kill, last, mistake }: { kill: RoundKill; last: boolean; mistake: string | null }) {
  const t = useT();
  const nick = (name: string, side: Side | null) => <span className={cn("min-w-0 truncate", side && sideText[side])}>{name}</span>;
  return (
    <button
      type="button"
      onClick={() => goBefore({ tick: kill.tick, key: deathKey(kill.victimSteamId) })}
      className={rowClass(last)}
    >
      <span className={LINE}>
        <EventClock tick={kill.tick} last={last} />
        {kill.attackerName ? nick(kill.attackerName, kill.attackerSide) : null}
        <span className="flex shrink-0 items-center gap-1 font-mono text-xs text-[var(--text-secondary)]">
          {weaponName(kill.weapon, t)}
          {kill.headshot && <Crosshair className="h-3 w-3" aria-label={t("replay2d.player.headshot")} />}
        </span>
        {nick(kill.victimName, kill.victimSide)}
      </span>
      {last && (
        <span className="-mt-1 flex items-center gap-1.5 pb-2">
          {mistake && (
            <>
              <span aria-hidden className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--mistake)] font-mono text-[11px] font-bold text-[var(--on-accent)]">
                !
              </span>
              <span className="min-w-0 truncate font-medium text-[var(--mistake)]">{mistake}</span>
            </>
          )}
          <span className="ml-auto shrink-0 font-mono text-xs">
            <Numbers n={kill.before} />
            <span className="text-[var(--text-tertiary)]"> → </span>
            <Numbers n={kill.after} />
          </span>
        </span>
      )}
    </button>
  );
}

function Numbers({ n }: { n: Alive }) {
  return (
    <>
      <span className={cn("font-semibold", sideText.CT)}>{n.CT}</span>
      <span className="text-[var(--text-tertiary)]">v</span>
      <span className={cn("font-semibold", sideText.T)}>{n.T}</span>
    </>
  );
}
