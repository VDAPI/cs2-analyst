"use client";

import { Input } from "@/components/ui";
import { BOARD_NAME_MAX, type BoardSide } from "@/lib/team/board";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { Dialog } from "./dialog";
import type { BoardDoc } from "./use-board-doc";

const select =
  "h-10 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-4)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-glow)] focus:outline-none pointer-coarse:h-11 pointer-coarse:text-base";

/** Name, map, side and rival of a tactic; every change saves itself like the board does. */
export function BoardSettings({
  doc,
  maps,
  rivals,
  onChange,
  onClose,
}: {
  doc: BoardDoc;
  maps: string[];
  rivals: Array<{ id: string; name: string }>;
  onChange: (patch: Partial<BoardDoc>, key?: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const sides: Array<[BoardSide | null, string]> = [
    ["T", "T"],
    ["CT", "CT"],
    [null, t("teamTactics.bothSides")],
  ];
  return (
    <Dialog title={t("teamTactics.settings")} onClose={onClose}>
      <div className="grid gap-4 p-4 text-sm text-[var(--text-secondary)] sm:p-5">
        <label className="grid gap-1.5">
          {t("teamTactics.name")}
          <Input defaultValue={doc.name} onChange={(e) => e.target.value.trim() && onChange({ name: e.target.value.trim() }, "board-name")} maxLength={BOARD_NAME_MAX} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1.5">
            {t("teamTactics.map")}
            <select value={doc.map} onChange={(e) => onChange({ map: e.target.value })} className={select}>
              {(maps.includes(doc.map) ? maps : [doc.map, ...maps]).map((m) => (
                <option key={m} value={m}>
                  {mapDisplayName(m)}
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-1.5" role="group" aria-label={t("teamTactics.side")}>
            {t("teamTactics.side")}
            <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-[var(--border)]">
              {sides.map(([side, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => onChange({ side })}
                  aria-pressed={doc.side === side}
                  className={cn("h-[38px] text-sm font-semibold focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:h-[42px]", doc.side === side ? "bg-[var(--accent-muted)] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]")}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {rivals.length > 0 && (
          <label className="grid gap-1.5">
            {t("teamTactics.against")}
            <select value={doc.rivalId ?? ""} onChange={(e) => onChange({ rivalId: e.target.value || null })} className={select}>
              <option value="">{t("teamTactics.anyRival")}</option>
              {rivals.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </Dialog>
  );
}
