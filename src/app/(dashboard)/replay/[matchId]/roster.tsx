"use client";

import { memo, useMemo } from "react";
import { ChevronDown } from "lucide-react";
import { shortMoney } from "@/app/(dashboard)/economy/[matchId]/money";
import { useLocale, useT } from "@/lib/i18n/client";
import { frameIndexAt } from "@/lib/replay/frames";
import { gunAt, isLiving } from "@/lib/replay/round-state";
import type { Side } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { PlayerToken } from "./player-token";
import { useReplayScreen } from "./replay-context";
import { focusRing, sideFill, sideText } from "./styles";
import { usePanel, useSideways } from "./use-panels";
import { weaponName } from "./weapon-name";

/** One side's players at the playhead, in the order they're numbered on the map. */
function useSideRows(side: Side) {
  const { roster, state, guns } = useReplayScreen();
  const frame = useReplayPlayer((s) => (s.round?.frames.length ? s.round.frames[frameIndexAt(s.round.frames, s.tick)] : null));
  // Who lives, as a string: it changes with a death, not with every tick.
  const living = useReplayPlayer((s) => (state ? [...roster.keys()].filter((id) => isLiving(state, id, s.tick)).join() : ""));
  return useMemo(() => {
    const now = new Map(frame?.players.map((p) => [p.steamId, p]));
    const alive = new Set(living.split(","));
    return [...roster.values()]
      .filter((p) => p.side === side)
      .map((p) => {
        const live = alive.has(p.steamId) ? now.get(p.steamId) : undefined;
        // Not in the frame: left the server. No frames at all: just the names.
        const gun = frame && live?.isAlive ? gunAt(guns.get(p.steamId), frame.tick, live.weapon) : { weapon: "", out: false };
        return { ...p, health: live?.isAlive ? live.health : 0, dead: frame ? !live?.isAlive : false, ...gun };
      });
  }, [roster, guns, frame, living, side]);
}

/** Side panel: header with the score, folds to a row of numbers. */
export function Roster({ side }: { side: Side }) {
  const t = useT();
  const { roundScore, ownSide, viewer } = useReplayScreen();
  const [open, toggle] = usePanel(side === "CT" ? "ct" : "t");
  const rows = useSideRows(side);
  return (
    <section>
      <button type="button" onClick={toggle} aria-expanded={open} className={cn("group flex h-10 w-full items-center gap-2 rounded-lg px-1.5 text-left", focusRing)}>
        <span className={cn("font-display text-[15px] font-semibold", sideText[side])}>{side}</span>
        {ownSide && viewer.team && <span className="min-w-0 truncate text-[13px] text-[var(--text-tertiary)]">{ownSide === side ? viewer.team.name : t("replay2d.player.rivals")}</span>}
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-[var(--text-tertiary)] opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100", !open && "-rotate-90 opacity-100")} aria-hidden />
        {open ? (
          <span className="ml-auto shrink-0 pl-1">
            <BuyLabel side={side} amount />
          </span>
        ) : (
          <span className="mr-auto flex gap-1">
            {rows.map((p) => (
              <PlayerToken key={p.steamId} slot={p.slot} side={side} dead={p.dead} />
            ))}
          </span>
        )}
        <span className={cn("shrink-0 font-mono text-[26px] font-bold leading-none", sideText[side])}>{roundScore[side]}</span>
      </button>
      {open && <Rows rows={rows} />}
    </section>
  );
}

/** "Full · $26,7k": what the side bought for the round. Nothing when the match has no trustworthy amounts. */
export function BuyLabel({ side, amount, className }: { side: Side; amount?: boolean; className?: string }) {
  const t = useT();
  const locale = useLocale();
  const { buys } = useReplayScreen();
  const round = useReplayPlayer((s) => s.roundNumber);
  const bought = buys[round]?.[side];
  if (!bought) return null;
  const { buy, gear } = bought;
  return (
    <span className={cn("whitespace-nowrap text-xs text-[var(--text-secondary)]", className)}>
      {t(`raport.ekonomia.buy.${buy}`)}
      {/* Everybody has the same on a pistol round. */}
      {amount && buy !== "PISTOL" && <span className="font-mono text-[var(--text-tertiary)]"> ${shortMoney(gear, locale)}</span>}
    </span>
  );
}

/**
 * Phone: both sides next to each other, all ten in sight. Where there is little
 * room (a phone on its side) the rows get lower rather than leave somebody out;
 * a player can be picked on the map as well.
 */
export function RosterPair() {
  const ct = useSideRows("CT");
  const t = useSideRows("T");
  /** Low rows have no room for a second line. */
  const stacked = !useSideways();
  return (
    <div className="grid min-h-0 max-h-[13.75rem] flex-1 grid-cols-2 gap-2 overflow-y-auto">
      <Rows rows={ct} phone stacked={stacked} />
      <Rows rows={t} phone stacked={stacked} />
    </div>
  );
}

function Rows({ rows, phone, stacked }: { rows: ReturnType<typeof useSideRows>; phone?: boolean; stacked?: boolean }) {
  const selected = useReplayPlayer((s) => s.selected);
  return (
    <ul className={cn("min-w-0", phone && "flex min-h-0 flex-col")}>
      {rows.map((p) => (
        <li key={p.steamId} className={cn(phone && "max-h-11 min-h-[30px] flex-1")}>
          <PlayerRow {...p} selected={p.steamId === selected} phone={phone} stacked={stacked} />
        </li>
      ))}
    </ul>
  );
}

const PlayerRow = memo(function PlayerRow({
  steamId,
  name,
  slot,
  side,
  health,
  dead,
  weapon,
  out,
  selected,
  phone,
  stacked,
}: {
  steamId: string;
  name: string;
  slot: number;
  side: Side;
  health: number;
  dead: boolean;
  weapon: string;
  /** In hand now; the gun steps back while they hold a knife, a grenade or the bomb. */
  out: boolean;
  selected: boolean;
  /** As high as the list lets it be. */
  phone?: boolean;
  /** Weapon under the nick. */
  stacked?: boolean;
}) {
  const t = useT();
  const gun = weapon && weaponName(weapon, t);
  const gunText = cn("font-mono text-xs transition-colors", out ? "text-[var(--text-secondary)]" : "text-[var(--text-disabled)]");
  return (
    <button
      type="button"
      onClick={() => useReplayPlayer.getState().select(steamId)}
      aria-pressed={selected}
      title={name}
      className={cn(
        "relative flex w-full items-center gap-1.5 rounded-lg px-1.5 text-left transition-colors",
        phone ? "h-full" : "h-10 [@media(min-height:960px)]:h-12",
        focusRing,
        selected ? "bg-[var(--accent-muted)] shadow-[inset_0_0_0_1px_var(--border-active)]" : "hover:bg-[var(--surface-2)]"
      )}
    >
      <PlayerToken slot={slot} side={side} dead={dead} />
      <span className={cn("min-w-0 flex-1", dead && "opacity-45")}>
        <span className={cn("block truncate text-sm", stacked ? "leading-[17px]" : "leading-5")}>{name}</span>
        {stacked && gun && <span className={cn("block truncate leading-[13px]", gunText)}>{gun}</span>}
      </span>
      {dead && <span className="sr-only">{t("replay2d.player.dead")}</span>}
      {!stacked && gun && <span className={cn("shrink-0", gunText)}>{gun}</span>}
      {health > 0 && (
        <>
          <span className="w-6 shrink-0 text-right font-mono text-[13px] tabular-nums">{health}</span>
          <span aria-hidden className="absolute bottom-[2px] left-8 right-1.5 h-0.5 overflow-hidden rounded-full bg-[var(--surface-3)]">
            <span className={cn("block h-full rounded-full", sideFill[side])} style={{ width: `${Math.min(100, health)}%` }} />
          </span>
        </>
      )}
    </button>
  );
});
