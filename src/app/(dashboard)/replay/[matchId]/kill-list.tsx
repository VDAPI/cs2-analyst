"use client";

import { useEffect, useRef } from "react";
import { ChevronDown, Crosshair } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import { lastKillIndex, type Alive, type RoundKill } from "@/lib/replay/round-state";
import { TICK_RATE, type Side } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { LEAD_S, useReplayScreen } from "./replay-context";
import { focusRing, sideText } from "./styles";
import { usePanel } from "./use-panels";
import { weaponName } from "./weapon-name";

const NO_KILLS: RoundKill[] = [];

/** Kills up to the playhead. */
export function useVisibleKills(): RoundKill[] {
  const { state } = useReplayScreen();
  const kills = state?.kills ?? NO_KILLS;
  const count = useReplayPlayer((s) => lastKillIndex(kills, s.tick) + 1);
  return kills.slice(0, count);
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
  const kills = useVisibleKills();
  const { state, locked } = useReplayScreen();
  const list = useRef<HTMLOListElement>(null);
  // The newest one stays in sight.
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [kills.length]);

  if (kills.length === 0) return <p className="px-1.5 py-2 text-[13px] text-[var(--text-tertiary)]">{t("replay2d.player.noKills")}</p>;
  return (
    <ol ref={list} inert={locked} className="min-h-0 flex-1 overflow-y-auto">
      {kills.map((k, i) => (
        <li key={`${k.tick}-${k.victimSteamId}`}>
          <KillRow kill={k} last={i === kills.length - 1} mistake={state?.critical.get(k.victimSteamId)?.label ?? null} />
        </li>
      ))}
    </ol>
  );
}

function KillRow({ kill, last, mistake }: { kill: RoundKill; last: boolean; mistake: string | null }) {
  const t = useT();
  const clock = useReplayPlayer((s) => (s.round ? clockAt(s.round, kill.tick) : ""));
  const nick = (name: string, side: Side | null) => <span className={cn("min-w-0 truncate", side && sideText[side])}>{name}</span>;
  return (
    <button
      type="button"
      onClick={() => useReplayPlayer.getState().seek(kill.tick - LEAD_S * TICK_RATE)}
      className={cn("w-full rounded-lg px-1.5 text-left text-[13px] transition-colors", focusRing, last ? "bg-[var(--surface-3)]" : "hover:bg-[var(--surface-2)]")}
    >
      <span className="flex h-9 items-center gap-2 max-lg:h-11">
        <span className={cn("shrink-0 font-mono", last ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]")}>{clock}</span>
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
