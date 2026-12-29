"use client";

import { memo } from "react";
import { Bomb, ShieldCheck, Skull, Timer } from "lucide-react";
import { severityFill, sideFill } from "@/app/(dashboard)/replay/[matchId]/styles";
import { useT } from "@/lib/i18n/client";
import type { EndReason, Moment, RoundState } from "@/lib/replay/round-state";
import type { Side } from "@/lib/replay/types";
import { cn } from "@/lib/utils/cn";
import { AlertBadge } from "./alert-badge";
import {
  DOT_R, LINES_HEIGHT, lane, ROW_Y, rulerMarks, SURVIVOR_ROW, survivorGroups, SURVIVORS_LEFT, type DeathGroup, type DeathMark, type RowMark, type TimeScale,
} from "./layout";

const sideVar = (side: Side) => (side === "CT" ? "var(--ct-blue)" : "var(--t-gold)");

/** Every player's line. `hot` = the kill being shown: its killer's line stands out. The selected player's is edged in violet, as on the map. */
export const Lines = memo(function Lines({ state, scale, hot, selected }: { state: RoundState; scale: TimeScale; hot: DeathMark | null; selected: string | null }) {
  return (["CT", "T"] as const).map((side) =>
    state.lines[side].map((l, i) => {
      const { y, height } = lane(side, i, state.lines[side].length);
      const killer = hot?.kill.attackerSteamId === l.steamId && hot.kill.attackerSide !== null;
      const picked = l.steamId === selected;
      return (
        <div
          key={l.steamId}
          className="absolute left-0 rounded-sm"
          style={{
            top: y,
            height,
            width: scale.tickToX(l.until),
            background: sideVar(side),
            opacity: killer || picked ? 1 : 0.9,
            boxShadow: picked ? "0 0 0 1.5px var(--accent)" : killer ? "0 0 0 1.5px var(--text-primary)" : undefined,
          }}
        />
      );
    })
  );
});

/** From the killer's line to the victim's marker, in the killer's color: white is the playhead. */
export function KillLink({ state, scale, groups, hot }: { state: RoundState; scale: TimeScale; groups: DeathGroup[]; hot: DeathMark }) {
  const side = hot.kill.attackerSide;
  const lines = side ? state.lines[side] : [];
  const i = lines.findIndex((l) => l.steamId === hot.kill.attackerSteamId);
  const group = groups.find((g) => g.marks.some((m) => m.index === hot.index));
  if (!side || i < 0 || !group) return null;
  const { y, height } = lane(side, i, lines.length);
  const from = y + height / 2;
  const x = scale.tickToX(hot.kill.tick);
  return (
    <>
      <div
        className={cn("absolute w-0.5 -translate-x-1/2 shadow-[0_0_0_1px_var(--surface-1)]", sideFill[side])}
        style={{ left: x, top: Math.min(from, group.y), height: Math.abs(from - group.y) }}
      />
      <div className={cn("absolute size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_0_1px_var(--surface-1)]", sideFill[side])} style={{ left: x, top: from }} />
    </>
  );
}

/** Still ahead of the head: about half as bright, on an opaque ground so the lines don't show through. */
const ahead = (color: string) => `color-mix(in srgb, ${color} 55%, var(--surface-1))`;

/** Violet hugs the selected player's marker, white stands off the one being shown; both fit. */
const ring = (picked: boolean, on: boolean) =>
  picked
    ? `0 0 0 2.5px var(--accent), 0 0 0 4px var(--${on ? "text-primary" : "surface-1"})`
    : `0 0 0 2px var(--surface-1)${on ? ", 0 0 0 3.5px var(--text-primary)" : ""}`;

/**
 * Deaths, numbered like the rosters and the map. `shown` = index of the kill to
 * ring, `last` = the latest one that has happened, `critical` = the "!" to show.
 */
export const Deaths = memo(function Deaths({
  groups,
  critical,
  shown,
  last,
  selected,
}: {
  groups: DeathGroup[];
  critical: RoundState["critical"];
  shown: number;
  last: number;
  selected: string | null;
}) {
  return groups.map((g) => {
    const on = g.marks.some((m) => m.index === shown);
    const many = g.marks.length > 1;
    const future = (m: DeathMark) => m.index > last && m.index !== shown;
    const dim = g.marks.every(future);
    const picked = (m: DeathMark) => m.kill.victimSteamId === selected;
    return (
      <div
        key={g.marks[0].kill.victimSteamId}
        className="absolute rounded-full font-mono text-xs font-bold text-[var(--on-accent)]"
        style={{
          left: g.x - g.width / 2,
          top: g.y - DOT_R,
          width: g.width,
          height: DOT_R * 2,
          lineHeight: `${DOT_R * 2}px`,
          background: dim ? ahead(sideVar(g.side)) : sideVar(g.side),
          boxShadow: ring(!many && picked(g.marks[0]), on),
          zIndex: on ? 1 : undefined,
        }}
      >
        {g.marks.map((m) => (
          <span
            key={m.index}
            // On a shared marker the violet goes round the player's own number.
            className={cn("absolute top-0 w-4 -translate-x-1/2 text-center", many && picked(m) && "top-[2px] w-[13px] rounded-full bg-[var(--accent)] leading-[14px]")}
            style={{ left: m.x - g.x + g.width / 2, opacity: many && !dim && (future(m) || (on && m.index !== shown)) ? 0.5 : 1 }}
          >
            {m.slot}
          </span>
        ))}
        {g.marks.map((m) => {
          if (!critical.has(m.kill.victimSteamId)) return null;
          // Single: on the marker's shoulder. Shared: over its own number.
          const left = m.x - g.x + g.width / 2 + (many ? 0 : 11);
          const up = many ? -1 : 3;
          return (
            <span
              key={`!${m.index}`}
              className="absolute grid -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--surface-1)] shadow-[0_0_0_2px_var(--surface-1)]"
              style={{ left, top: g.side === "CT" ? up : DOT_R * 2 - up }}
            >
              <span className={cn("grid", future(m) && "opacity-55")}>
                <AlertBadge size={13} />
              </span>
            </span>
          );
        })}
      </div>
    );
  });
});

/** The mistakes list as diamonds in one row, in the list's colours. `activeId` = the finding to ring. */
export const Mistakes = memo(function Mistakes({ marks, activeId }: { marks: RowMark<Moment>[]; activeId: string | null }) {
  return marks.map((m) => {
    const on = m.items.some((i) => i.items.some((f) => f.id === activeId));
    return (
      <span
        key={m.items[0].top.id}
        className={cn("absolute size-2 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px]", severityFill[m.items[0].top.severity])}
        style={{ left: m.x, top: ROW_Y, boxShadow: `0 0 0 2px var(--surface-1)${on ? ", 0 0 0 3.5px var(--text-primary)" : ""}` }}
      />
    );
  });
});

/** Who lived, where their lines run out: as quiet as what is still ahead, since it tells the end. */
export const Survivors = memo(function Survivors({ state }: { state: RoundState }) {
  const t = useT();
  return survivorGroups(state).map(({ side, slots, cols, top }) => {
    const label = `${t("replay2d.timeline.survived")} ${side}: ${slots.join(", ")}`;
    return (
      <span
        key={side}
        role="img"
        aria-label={label}
        title={label}
        className="absolute left-full grid text-center font-mono text-xs font-bold"
        style={{
          top,
          marginLeft: SURVIVORS_LEFT,
          gridTemplateColumns: `repeat(${cols}, 12px)`,
          gridAutoRows: SURVIVOR_ROW,
          lineHeight: `${SURVIVOR_ROW}px`,
          color: `color-mix(in srgb, ${sideVar(side)} 65%, var(--surface-1))`,
        }}
      >
        {slots.map((n) => (
          <span key={n}>{n}</span>
        ))}
      </span>
    );
  });
});

const END_ICON: Record<EndReason, typeof Skull> = { elimination: Skull, defused: ShieldCheck, exploded: Bomb, time: Timer };

export const Ruler = memo(function Ruler({ state, scale, compact }: { state: RoundState; scale: TimeScale; compact: boolean }) {
  const t = useT();
  const { result } = state;
  const Icon = result && END_ICON[result.reason];
  return (
    <div className="absolute inset-x-0 h-3.5" style={{ top: LINES_HEIGHT + 1 }}>
      {rulerMarks(state, scale, compact ? 60 : 100).map((m) => (
        <span
          key={`${m.kind}${m.label}`}
          className={`absolute whitespace-nowrap font-mono text-xs leading-[14px] ${m.kind === "start" ? "" : "-translate-x-1/2"} ${
            m.kind === "plant" ? "font-semibold text-[var(--t-gold)]" : m.kind === "bomb" ? "text-[var(--t-gold)]" : "text-[var(--text-tertiary)]"
          }`}
          style={{ left: m.x }}
        >
          {m.label}
        </span>
      ))}
      {result && Icon && (
        <span className="absolute right-0 top-0" style={{ color: sideVar(result.winner) }} title={t(`replay2d.timeline.end.${result.reason}`)}>
          <Icon size={14} aria-hidden />
        </span>
      )}
    </div>
  );
});
