"use client";

import { Bomb, CornerUpRight, MousePointer2, Pencil, Type, UserPlus } from "lucide-react";
import { BOARD_COLORS, UTILITY_TYPES, type BoardColor, type BoardUtility } from "@/lib/team/board";
import { boardColor } from "@/lib/canvas/board-draw";
import { InfoPopover } from "@/components/ui";
import { NADE_VAR } from "@/components/team/play-map";
import { SIDE_VAR } from "@/components/studio/tones";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import type { Tool, Tools } from "./use-tools";

export const TOOLS: Array<{ tool: Tool; icon: React.ComponentType<{ className?: string }>; label: MessageKey; key: string }> = [
  { tool: "select", icon: MousePointer2, label: "teamTactics.toolSelect", key: "V" },
  { tool: "way", icon: CornerUpRight, label: "teamTactics.toolWay", key: "R" },
  { tool: "nade", icon: Bomb, label: "teamTactics.toolNade", key: "G" },
  { tool: "player", icon: UserPlus, label: "teamTactics.toolPlayer", key: "P" },
  { tool: "draw", icon: Pencil, label: "teamTactics.toolDraw", key: "D" },
  { tool: "text", icon: Type, label: "teamTactics.toolText", key: "T" },
];

export const NADE_LABEL: Record<BoardUtility, string> = { SMOKE: "Smoke", FLASH: "Flash", MOLOTOV: "Molotov", HE: "HE" };
export const NADE_KEY: Record<BoardUtility, string> = { SMOKE: "S", FLASH: "F", MOLOTOV: "M", HE: "H" };

const COLOR_LABEL: Record<BoardColor, MessageKey> = {
  ct: "teamBoard.colorCt",
  t: "teamBoard.colorT",
  accent: "teamBoard.colorViolet",
  lime: "teamBoard.colorLime",
  mistake: "teamBoard.colorRed",
  white: "teamBoard.colorWhite",
};

const SHORTCUTS: Array<[string, MessageKey]> = [
  ["← →", "teamTactics.keySteps"],
  ["Space", "teamTactics.play"],
  ["1–5", "teamTactics.toolPlayer"],
  ["N", "teamTactics.newStep"],
  ["S F M H", "teamTactics.toolNade"],
  ["Del", "teamTactics.remove"],
  ["Ctrl+Z", "teamTactics.undo"],
  ["Ctrl+Y", "teamTactics.redo"],
  ["Esc", "teamTactics.toolSelect"],
];

/** Tools: a column next to the map, on phones a bar under it. */
export function ToolRail({ tools, className }: { tools: Tools; className?: string }) {
  const t = useT();
  return (
    <div role="toolbar" aria-label={t("teamTactics.tools")} className={cn("flex min-w-0 lg:flex-col lg:py-1", className)}>
      {TOOLS.map(({ tool, icon: Icon, label, key }) => (
        <button
          key={tool}
          type="button"
          onClick={() => tools.pick(tool)}
          aria-pressed={tools.tool === tool}
          title={`${t(label)} (${key})`}
          className={cn(
            "flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium leading-none transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none lg:h-[58px] lg:flex-none",
            tools.tool === tool
              ? "bg-[var(--accent-muted)] text-[var(--text-primary)] shadow-[inset_0_2px_0_var(--accent)] lg:shadow-[inset_2px_0_0_var(--accent)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          )}
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden />
          {t(label)}
        </button>
      ))}
      <span className="mt-auto hidden justify-center pb-2 lg:flex pointer-coarse:lg:hidden">
        <InfoPopover label={t("teamTactics.shortcuts")}>
          <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1">
            {[...TOOLS.map(({ key, label }): [string, MessageKey] => [key, label]), ...SHORTCUTS].map(([key, label]) => (
              <div key={key} className="contents">
                <dt className="font-mono text-[var(--text-secondary)]">{key}</dt>
                <dd>{t(label)}</dd>
              </div>
            ))}
          </dl>
        </InfoPopover>
      </span>
    </div>
  );
}

const option =
  "grid h-9 min-w-9 place-items-center rounded-md px-2 text-[13px] font-semibold focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:min-w-11";

/** What the open tool can be set to; nothing for the ones without a choice. */
export function ToolOptions({ tools, className }: { tools: Tools; className?: string }) {
  const t = useT();
  const { tool } = tools;
  if (tool === "select") return null;
  return (
    <div className={cn("flex max-w-full items-center gap-0.5 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-1)] p-1", className)}>
      {tool === "nade" &&
        UTILITY_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => tools.pickNade(type)}
            aria-pressed={tools.nade === type}
            title={`${NADE_LABEL[type]} (${NADE_KEY[type]})`}
            className={cn(option, "flex items-center gap-1.5", tools.nade === type ? "bg-[var(--accent-muted)] text-[var(--text-primary)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]")}
          >
            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: NADE_VAR[type] }} />
            {NADE_LABEL[type]}
          </button>
        ))}
      {tool === "player" &&
        (["T", "CT"] as const).map((side) => (
          <button
            key={side}
            type="button"
            onClick={() => tools.setPlayerSide(side)}
            aria-pressed={tools.playerSide === side}
            style={{ color: SIDE_VAR[side] }}
            className={cn(option, "min-w-12 font-mono", tools.playerSide === side ? "bg-[var(--accent-muted)]" : "opacity-70 hover:opacity-100")}
          >
            {side}
          </button>
        ))}
      {(tool === "draw" || tool === "text") &&
        BOARD_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => tools.setColor(c)}
            aria-pressed={tools.color === c}
            aria-label={t(COLOR_LABEL[c])}
            className={cn(option, "px-0", tools.color === c && "bg-[var(--accent-muted)]")}
          >
            <span aria-hidden className={cn("h-4 w-4 rounded-full", tools.color === c && "shadow-[0_0_0_2px_var(--surface-1),0_0_0_4px_var(--text-primary)]")} style={{ background: boardColor(c) }} />
          </button>
        ))}
      {tool === "way" && (
        <button
          type="button"
          onClick={() => tools.setDashed(!tools.dashed)}
          aria-pressed={tools.dashed}
          className={cn(option, "flex items-center gap-2 whitespace-nowrap", tools.dashed ? "bg-[var(--accent-muted)] text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}
        >
          <svg aria-hidden viewBox="0 0 20 4" className="h-1 w-5" fill="none">
            <path d="M0 2h20" stroke="currentColor" strokeWidth={2.5} strokeDasharray="4.5 3" />
          </svg>
          {t("teamBoard.dashed")}
        </button>
      )}
    </div>
  );
}
