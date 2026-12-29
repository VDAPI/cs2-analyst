"use client";

import { useRef, useState } from "react";
import { ChevronRight, GripVertical, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";
import { SIDE_VAR } from "@/components/studio/tones";
import { tokenNumbers } from "@/lib/canvas/board-draw";
import { endOf, playerIn, tellingStep, type BoardNade, type BoardSide, type BoardStep } from "@/lib/team/board";
import { boardNick, castSlots, type BoardCast, type CastRole } from "@/lib/team/board-cast";
import { placeAt, type BoardPlace } from "@/lib/team/board-place-name";
import { throwsOf } from "@/lib/team/board-time";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { NadeCounts } from "./nade-counts";
import { PlayerDot } from "./step-tasks";

const roleName = (t: TFunction, r: CastRole | null | undefined) => (r ? [t(`roles.name.${r.role}`), r.site].filter(Boolean).join(" ") : null);

interface CastListProps {
  steps: BoardStep[];
  side: BoardSide;
  places: BoardPlace[];
  cast: BoardCast;
  /** Whose jobs they were at first, by player id. */
  was: Record<string, string>;
  /** Who is waiting to be swapped; his job shows on the map. */
  picked: string | null;
  /** A job was tapped, here or on the map. */
  onPick: (id: string) => void;
  onSwap: (a: string, b: string) => void;
  /** Somebody from the bench takes the picked job. */
  onBench: (name: string) => void;
  onRestore: () => void;
  onDone: () => void;
  className?: string;
}

/** "Obsada": who of ours plays which job. Tap two to swap them, or drag one onto the other. */
export function CastList({ steps, side, places, cast, was, picked, onPick, onSwap, onBench, onRestore, onDone, className }: CastListProps) {
  const t = useT();
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{ id: string; y: number; dy: number; over: string | null } | null>(null);
  /** The click that ends a drag is not a tap. */
  const dragged = useRef(false);

  const slots = castSlots(steps, side);
  const numbers = tokenNumbers(steps);
  const main = steps[tellingStep(steps, side)];
  const nades = steps.flatMap((_, i) => throwsOf(steps, i));
  const roles = new Map([...cast.five, ...cast.bench].map((p) => [boardNick(p.name), p.role]));
  const names = new Set(slots.map((s) => s.label));
  const bench = [...cast.five, ...cast.bench].map((p) => boardNick(p.name)).filter((n) => !names.has(n));

  const overAt = (y: number, id: string) =>
    [...(list.current?.children ?? [])].flatMap((row) => {
      const box = row.getBoundingClientRect();
      const other = (row as HTMLElement).dataset.slot;
      return other && other !== id && y >= box.top && y < box.bottom ? [other] : [];
    })[0] ?? null;

  return (
    <section aria-label={t("teamTactics.cast")} className={cn("flex min-h-0 flex-col bg-[var(--surface-1)]", className)}>
      <header className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] py-1 pl-3 pr-2 sm:pl-5 sm:pr-3">
        <span className="min-w-0">
          <h2 className="font-display text-base font-semibold leading-5">{t("teamTactics.cast")}</h2>
          <span aria-live="polite" className={cn("block truncate text-xs leading-4", picked ? "text-[var(--accent-hover)]" : "text-[var(--text-secondary)]")}>
            {t(picked ? "teamTactics.castWith" : "teamTactics.castHint")}
          </span>
        </span>
        <Button size="sm" onClick={onDone} className="shrink-0 pointer-coarse:h-11">
          {t("teamTactics.castDone")}
        </Button>
      </header>
      <ul ref={list} className="min-h-0 divide-y divide-[var(--border)] overflow-y-auto">
        {slots.map((p) => {
          const own: BoardNade[] = nades.filter((n) => n.by === p.id);
          const end = playerIn(main, p.id) ? endOf(main, p.id) : null;
          const to = end && placeAt(places, end);
          const role = roleName(t, roles.get(p.label));
          const from = was[p.id] ?? null;
          const fromRole = from ? roleName(t, cast.slots[from]) : null;
          /** Our entry plays their entry's job. */
          const fits = role != null && role === fromRole;
          const on = picked === p.id;
          const moving = drag?.id === p.id;
          const target = drag ? drag.over === p.id : picked != null && !on;
          return (
            <li key={p.id} data-slot={p.id} className={cn("relative", moving && "z-10")}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => {
                  if (!dragged.current) onPick(p.id);
                  dragged.current = false;
                }}
                onPointerDown={(e) => {
                  dragged.current = false;
                  if (e.button !== 0 || (e.pointerType !== "mouse" && !(e.target as Element).closest("[data-grip]"))) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDrag({ id: p.id, y: e.clientY, dy: 0, over: null });
                }}
                onPointerMove={(e) => {
                  if (!drag) return;
                  const dy = e.clientY - drag.y;
                  if (Math.abs(dy) > 6) dragged.current = true;
                  if (dragged.current) setDrag({ ...drag, dy, over: overAt(e.clientY, p.id) });
                }}
                onPointerUp={() => {
                  if (drag?.over && dragged.current) onSwap(p.id, drag.over);
                  setDrag(null);
                }}
                onPointerCancel={() => setDrag(null)}
                className={cn(
                  "flex h-[52px] w-full min-w-0 select-none items-center gap-2.5 pl-3 pr-1 text-left transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:pl-5",
                  on ? "bg-[var(--accent-muted)] shadow-[inset_2px_0_0_var(--accent)]" : "hover:bg-[var(--surface-3)]",
                  target && drag && "bg-[var(--accent-muted)] shadow-[inset_0_0_0_2px_var(--accent)]"
                )}
              >
                <PlayerDot number={numbers.get(p.id) ?? ""} side={side} />
                <span className="min-w-0 flex-1">
                  {/* What is dragged is who; the job stays where it is. */}
                  <span
                    className={cn("flex w-fit max-w-full items-baseline gap-1.5 rounded text-sm leading-5", moving && dragged.current && "bg-[var(--surface-4)] px-1.5 shadow-[var(--shadow-md)]")}
                    style={moving ? { transform: `translateY(${drag.dy}px)` } : undefined}
                  >
                    <b className="truncate font-semibold">{p.label}</b>
                    {role && !fits && <span className="shrink-0 text-xs text-[var(--text-secondary)]">{role}</span>}
                  </span>
                  {from && (
                    <span className="flex min-w-0 text-xs leading-4 text-[var(--text-tertiary)]">
                      {/* "luchov entry = entry" says who already, and has to fit next to the grenades. */}
                      <span className="truncate">{fits ? from : t("teamTactics.castFor", { name: from })}</span>
                      {fromRole && (
                        <span className="shrink-0 whitespace-pre">
                          {fits ? " " : " · "}
                          {fits ? <span className="font-medium text-[var(--good)]">{`${role} = ${fromRole}`}</span> : fromRole}
                        </span>
                      )}
                    </span>
                  )}
                </span>
                <span className="grid shrink-0 justify-items-end gap-0.5">
                  {to && (
                    <span className="flex max-w-28 items-center gap-0.5 text-sm leading-5">
                      <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: SIDE_VAR[side] }} aria-hidden />
                      <span className="truncate">{to}</span>
                    </span>
                  )}
                  <NadeCounts nades={own} className="gap-1 text-xs leading-4" />
                </span>
                <span data-grip className="grid h-full w-8 pointer-fine:w-6 shrink-0 cursor-grab touch-none place-items-center text-[var(--text-tertiary)]">
                  <GripVertical className="h-4 w-4" aria-hidden />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {(bench.length > 0 || Object.keys(was).length > 0) && (
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--border)] px-3 py-2 sm:px-5">
          {bench.map((name) => (
            <button
              key={name}
              type="button"
              disabled={!picked}
              onClick={() => onBench(name)}
              className="h-8 max-w-40 truncate rounded-md border border-[var(--border-hover)] px-2.5 text-[13px] font-medium transition-colors enabled:hover:border-[var(--accent)] disabled:text-[var(--text-tertiary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11"
            >
              {name}
            </button>
          ))}
          {Object.keys(was).length > 0 && (
            <button type="button" onClick={onRestore} className="ml-auto flex h-8 items-center gap-1.5 rounded px-1 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              {t("teamTactics.castRestore")}
            </button>
          )}
        </footer>
      )}
    </section>
  );
}
