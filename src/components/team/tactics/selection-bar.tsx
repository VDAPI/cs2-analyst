"use client";

import { Pencil, Trash2 } from "lucide-react";
import { MAX_TEXT, type BoardItem, type XY } from "@/lib/team/board";
import { useT } from "@/lib/i18n/client";
import type { StageView } from "./board-stage";

const button =
  "grid h-9 w-9 place-items-center rounded-md focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11";

/** Where the bar hangs: the item itself, or the middle of a line. */
const anchor = (i: BoardItem): XY => ("points" in i ? i.points[Math.floor((i.points.length - 1) / 2)] : [i.x, i.y]);

/** Next to what is selected on the map: rename it (players, text) and remove it. */
export function SelectionBar({
  item,
  view,
  renaming,
  onRename,
  onRenaming,
  onRemove,
}: {
  item: BoardItem;
  view: StageView;
  renaming: boolean;
  onRename: (text: string) => void;
  onRenaming: (on: boolean) => void;
  onRemove: () => void;
}) {
  const t = useT();
  const p = view.toPx(anchor(item));
  const text = item.kind === "player" ? item.label : item.kind === "text" ? item.text : null;
  const half = renaming ? 110 : text != null ? 50 : 26;
  const above = p.y > 84;
  if (p.x < 0 || p.y < 0 || p.x > view.width || p.y > view.height) return null;

  return (
    <div
      className="absolute z-10 flex -translate-x-1/2 items-center rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] p-0.5 shadow-[var(--shadow-md)]"
      style={{ left: Math.min(view.width - half - 6, Math.max(half + 6, p.x)), ...(above ? { bottom: view.height - p.y + 24 } : { top: p.y + 34 }) }}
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
            className="h-9 w-40 rounded-md bg-transparent px-2 text-base text-[var(--text-primary)] focus:outline-none md:text-sm pointer-coarse:h-11"
          />
        ) : (
          <button type="button" onClick={() => onRenaming(true)} aria-label={t("teamTactics.rename")} title={t("teamTactics.rename")} className={`${button} text-[var(--text-secondary)] hover:text-[var(--text-primary)]`}>
            <Pencil className="h-4 w-4" aria-hidden />
          </button>
        ))}
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onRemove} aria-label={t("teamTactics.remove")} title={`${t("teamTactics.remove")} (Del)`} className={`${button} text-[var(--mistake)] hover:bg-[var(--mistake-muted)]`}>
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}
