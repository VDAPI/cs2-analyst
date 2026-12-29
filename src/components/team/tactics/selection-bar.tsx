"use client";

import { Pencil, Trash2 } from "lucide-react";
import { SIDE_VAR } from "@/components/studio/tones";
import { MAX_TEXT, type BoardItem, type BoardSide, type XY } from "@/lib/team/board";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { StageView } from "./board-stage";
import { ClockField } from "./step-panel";

const button =
  "grid h-9 w-9 place-items-center rounded-md focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11";

/** Where the bar hangs: the item itself, or the middle of a line. */
const anchor = (i: BoardItem): XY => ("points" in i ? i.points[Math.floor((i.points.length - 1) / 2)] : [i.x, i.y]);

/**
 * Rename (players, text), say who throws (grenades) and remove what is
 * selected. Next to it on a wide screen; on a phone it would cover the
 * neighbours, so there it sits in the corner of the map: at the top for a
 * player (his job is written at the bottom) and when the item is down there.
 */
export function SelectionBar({
  item,
  view,
  raised,
  throwers,
  onThrower,
  onClock,
  nicks,
  renaming,
  onRename,
  onRenaming,
  onRemove,
}: {
  item: BoardItem;
  view: StageView;
  /** What the tool's options take at the bottom of a phone's map, px: sit above them. */
  raised: number;
  /** Who could throw the selected grenade; empty = not a question here. */
  throwers: Array<{ id: string; side: BoardSide; number: string; name: string }>;
  onThrower: (id: string | null) => void;
  /** Sets when the grenade is thrown; null = not a question here. */
  onClock: ((clock: number | undefined) => void) | null;
  /** Offered while a player is renamed: the team's own five. */
  nicks: string[];
  renaming: boolean;
  onRename: (text: string) => void;
  onRenaming: (on: boolean) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const p = view.toPx(anchor(item));
  const text = item.kind === "player" ? item.label : item.kind === "text" ? item.text : null;
  const by = item.kind === "util" ? item.by : undefined;
  const perRow = Math.min(5, throwers.length);
  const half = renaming ? 110 : text != null ? 50 : 26 + perRow * 18 + (onClock ? 36 : 0);
  const foot = raised + 8;
  const above = p.y > 84 + (throwers.length ? 20 : 0);
  const atTop = item.kind === "player" || (p.y > view.height - foot - 72 && p.y < view.height - foot + 20 && p.x > view.width - 2 * half - perRow * 8 - 24);
  const outside = p.x < 0 || p.y < 0 || p.x > view.width || p.y > view.height;

  return (
    <div
      className={cn(
        "absolute z-10 flex items-center rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] p-0.5 max-lg:right-2 lg:-translate-x-1/2 lg:shadow-[var(--shadow-md)]",
        atTop ? "max-lg:top-14" : "max-lg:bottom-(--bar-foot)",
        above ? "lg:bottom-(--bar-y)" : "lg:top-(--bar-y)",
        "lg:left-(--bar-x)",
        outside && "lg:hidden"
      )}
      style={{ "--bar-foot": `${foot}px`, "--bar-x": `${Math.min(view.width - half - 6, Math.max(half + 6, p.x))}px`, "--bar-y": `${above ? view.height - p.y + 24 : p.y + 34}px` } as React.CSSProperties}
    >
      {text != null &&
        (renaming ? (
          <input
            autoFocus
            defaultValue={text}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => e.target.value.trim() && onRename(e.target.value)}
            onBlur={() => onRenaming(false)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && onRenaming(false)}
            maxLength={item.kind === "text" ? MAX_TEXT : 16}
            aria-label={t("teamTactics.rename")}
            list={item.kind === "player" && nicks.length > 0 ? "taktyka-nicki" : undefined}
            className="h-9 w-40 rounded-md bg-transparent px-2 text-base text-[var(--text-primary)] focus:outline-none md:text-sm pointer-coarse:h-11"
          />
        ) : (
          <button type="button" onClick={() => onRenaming(true)} aria-label={t("teamTactics.rename")} title={t("teamTactics.rename")} className={`${button} text-[var(--text-secondary)] hover:text-[var(--text-primary)]`}>
            <Pencil className="h-4 w-4" aria-hidden />
          </button>
        ))}
      {renaming && item.kind === "player" && (
        <datalist id="taktyka-nicki">
          {nicks.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
      )}
      {onClock && item.kind === "util" && (
        <span className="pl-1 pr-0.5">
          <ClockField key={`${item.id}:${item.clock}`} value={item.clock} label="teamTactics.throwClock" onChange={onClock} />
        </span>
      )}
      {throwers.length > 0 && (
        <div role="group" aria-label={t("teamTactics.thrower")} className="grid" style={{ gridTemplateColumns: `repeat(${perRow}, auto)` }}>
          <span className={cn("col-span-full truncate px-1.5 pt-1 text-xs leading-4", by ? "text-[var(--text-secondary)]" : "text-[var(--warning)]")}>{throwers.find((p) => p.id === by)?.name ?? t("teamTactics.thrower")}</span>
          {throwers.map((p) => (
            <button
              key={p.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onThrower(p.id === by ? null : p.id)}
              aria-pressed={p.id === by}
              aria-label={`${t("teamTactics.thrower")} ${p.name}`}
              title={p.name}
              className={button}
            >
              <span
                className={cn("grid h-6 w-6 place-items-center rounded-full border-2 font-mono text-xs font-bold", p.id === by && "text-[var(--on-accent)]")}
                style={p.id === by ? { background: SIDE_VAR[p.side], borderColor: SIDE_VAR[p.side] } : { color: SIDE_VAR[p.side], borderColor: "currentColor" }}
              >
                {p.number}
              </span>
            </button>
          ))}
        </div>
      )}
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onRemove} aria-label={t("teamTactics.remove")} title={`${t("teamTactics.remove")} (Del)`} className={`${button} text-[var(--mistake)] hover:bg-[var(--mistake-muted)]`}>
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
