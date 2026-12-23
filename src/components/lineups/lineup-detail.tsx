"use client";

import Link from "next/link";
import { Check, ChevronDown, Download, Play } from "lucide-react";
import { useState } from "react";
import { ReplayLink, replayHref } from "@/components/studio";
import { InfoPopover, buttonVariants } from "@/components/ui";
import { fmtClock } from "@/lib/analysis/utility";
import { isJudged } from "@/lib/analysis/utility-verdict";
import type { RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import { cfgHref } from "@/lib/training/cfg";
import { cn } from "@/lib/utils/cn";
import { CopySetpos } from "./copy-setpos";
import { ThrowIcon } from "./lineup-mark";
import { MasteryToggle } from "./mastery-toggle";
import { SetButton } from "./set-button";
import { LineupTiles, TECH_KEY } from "./stand-tile";
import { TYPE_NAME, VERDICT_KEY, type LineupItem, type ItemThrow } from "./types";

/** The replay opens two seconds before the grenade leaves the hand (64 ticks a second), like on /grenades. */
const LEAD_TICKS = 2 * 64;
const MAX_CHIPS = 12;
const MAX_PLAYERS = 6;

export interface DetailContext {
  map: string;
  config: RadarConfig | null;
  /** The team whose set the viewer changes; null = may not. */
  editTeamId: string | null;
  /** Several matches on screen: chips say which one. */
  dates: Record<string, string>;
}

const target = (x: ItemThrow) => ({ matchId: x.matchId, round: x.round, tick: Math.max(0, x.tick - LEAD_TICKS), player: x.steamId });

/** An opened row: how to throw it, every throw in 2D, who can do it, and the way to keep or practise it. */
export function LineupDetail({ item, no, ctx, hidePlayers }: { item: LineupItem; no: number; ctx: DetailContext; hidePlayers?: boolean }) {
  const t = useT();
  // Opened from a mistake in the report: the point is to practise.
  const [training, setTraining] = useState(item.note != null);
  // The clearest example: the last one that worked, else the last one.
  const example = item.throws.findLast((x) => x.verdict === "worked") ?? item.throws.at(-1);
  const chips = item.throws.slice(-MAX_CHIPS);
  const manyMatches = new Set(item.throws.map((x) => x.matchId)).size > 1;
  return (
    <div className="space-y-3 pb-3">
      {item.note && <p className="text-[13px] text-[var(--text-secondary)]">{item.note}</p>}
      {ctx.config && <LineupTiles item={item} config={ctx.config} />}
      {!item.way && (
        <div className="flex items-center gap-1 text-[13px] text-[var(--text-secondary)]">
          {item.techniques.map((x) => `${x.n}× ${t(TECH_KEY[x.technique])}`).join(" · ")}
        </div>
      )}

      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t("lineups.throws")}>
          {chips.map((x) => (
            <li key={`${x.matchId}|${x.steamId}|${x.tick}`}>
              <Link
                href={replayHref(target(x))}
                aria-label={`${t("studio.openReplay", { moment: `R${x.round}${x.clock != null ? ` ${fmtClock(x.clock)}` : ""}` })}, ${x.name}, ${t(VERDICT_KEY[x.verdict])}`}
                className="flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border)] px-2 font-mono text-[13px] transition-colors hover:border-[var(--border-hover)] hover:bg-[var(--surface-2)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11"
              >
                <Play aria-hidden className="h-3 w-3 fill-current text-[var(--accent-hover)]" />
                {manyMatches && <span className="text-[var(--text-tertiary)]">{ctx.dates[x.matchId]}</span>}
                <b className="font-semibold">R{x.round}</b>
                {x.clock != null && <span className="text-[var(--text-tertiary)]">{fmtClock(x.clock)}</span>}
                {isJudged(x.verdict) && <ThrowIcon type={item.type} verdict={x.verdict} className="h-3.5 w-3.5" />}
              </Link>
            </li>
          ))}
          {item.throws.length > chips.length && <li className="self-center font-mono text-[13px] text-[var(--text-tertiary)]">+{item.throws.length - chips.length}</li>}
        </ul>
      )}

      {!hidePlayers && item.players.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {item.players.slice(0, MAX_PLAYERS).map((p) => (
            <li key={p.steamId} className="flex min-w-0 items-center gap-1.5">
              <span className="max-w-40 truncate text-[var(--text-secondary)]">{p.name}</span>
              <span className="font-mono font-semibold">{p.n}×</span>
              {item.way && p.knows && item.change === 0 && (
                <span className="inline-flex items-center gap-0.5">
                  <Check aria-hidden className="h-3.5 w-3.5" />
                  {t("lineups.knows")}
                </span>
              )}
              {/* One player: the same number is in the row. */}
              {p.effect && item.players.length > 1 && (
                <span className="text-[var(--text-tertiary)]">· {t("lineups.effect", p.effect)}</span>
              )}
            </li>
          ))}
          {item.players.length > MAX_PLAYERS && <li className="font-mono text-[var(--text-tertiary)]">+{item.players.length - MAX_PLAYERS}</li>}
        </ul>
      )}

      {item.number && (
        <p className="text-xs text-[var(--text-tertiary)]">
          {t("lineups.fixedName", { name: `${TYPE_NAME[item.type]} ${item.to ?? ""}` })} <span className="font-mono">#{item.number}</span>
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {item.way && ctx.editTeamId && !item.inSet && <SetButton teamId={ctx.editTeamId} groupId={item.key} inSet={false} primary={item.keep && !item.note} />}
        {example && <ReplayLink target={target(example)} time={example.clock != null ? fmtClock(example.clock) : undefined} className="h-10" />}
        {item.setpos ? (
          <button type="button" onClick={() => setTraining(!training)} aria-expanded={training} className={buttonVariants({ variant: "secondary" })}>
            {t("lineups.train")}
            <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform", training && "rotate-180")} />
          </button>
        ) : (
          item.way && <InfoPopover label={t("lineups.noSetpos")}>{t("lineups.noSetposInfo")}</InfoPopover>
        )}
        {item.way && ctx.editTeamId && item.inSet && <SetButton teamId={ctx.editTeamId} groupId={item.key} inSet primary={false} />}
      </div>

      {training && item.setpos && (
        <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
          <code className="block break-all font-mono text-[13px] text-[var(--text-secondary)]">{item.setpos}</code>
          <div className="flex flex-wrap items-center gap-2">
            <CopySetpos command={item.setpos} />
            <a href={cfgHref(ctx.map, [{ key: item.key, no }])} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              <Download className="h-3.5 w-3.5" aria-hidden />
              .cfg
            </a>
            <MasteryToggle key={String(item.mastered)} map={ctx.map} lineupKey={item.key} initial={item.mastered} />
            <InfoPopover label={t("lineups.train")}>{t("lineups.howTo")}</InfoPopover>
          </div>
        </div>
      )}
    </div>
  );
}
