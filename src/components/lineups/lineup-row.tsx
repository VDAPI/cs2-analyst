"use client";

import { Check, ChevronDown, GraduationCap, ListChecks } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { KNOWS_FROM } from "@/lib/lineups/view";
import { cn } from "@/lib/utils/cn";
import { LineupDetail, type DetailContext } from "./lineup-detail";
import { LineupMark, ThrowIcon } from "./lineup-mark";
import { rowLabel } from "./row-text";
import { VERDICT_KEY, type LineupItem } from "./types";

/** Throws shown in a row, the latest ones; "+4" says how many more there are. A phone keeps the room for the name. */
const maxIcons = (item: LineupItem) => (item.effect ? 3 : 4);

/** One lineup (`no`: its circle on the map, `tag`: what tells it from others that say the same): what, from where, who, and each throw with its result. Opens its detail in place. */
export function LineupRow({ id, no, tag, item, open, shutOnPhone, onToggle, ctx, roster }: { id: string; no: number; tag?: string; item: LineupItem; open: boolean; shutOnPhone?: boolean; onToggle: () => void; ctx: DetailContext; roster?: Array<{ steamId: string; name: string }> }) {
  const t = useT();
  const { name, from, second } = rowLabel(item, t, !!roster);
  const facts = [
    ...second,
    tag,
    item.total.throws > item.throws.length ? t("lineups.samples", { n: item.total.throws, matches: item.total.matches }) : item.total.matches > 1 && t("lineups.inMatches", { n: item.total.matches }),
    item.pros ? t("lineups.pros", { n: item.pros }) : null,
  ].filter(Boolean);
  const icons = item.throws.slice(-maxIcons(item));
  const more = item.throws.length - icons.length;
  return (
    <li id={id} className={cn("scroll-mb-24 scroll-mt-20 border-b border-[var(--border)] last:border-b-0", open && "bg-[var(--accent-muted)] shadow-[inset_3px_0_var(--accent-hover)]")}>
      <div className="px-3 sm:px-5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="block w-full py-2 text-left focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
        >
          <span className="flex min-h-10 min-w-0 items-center gap-2 sm:gap-3">
          <LineupMark type={item.type} no={no} dashed={!item.way} />
          <span className="min-w-0 flex-1">
            <span className="flex gap-[0.3em] overflow-hidden whitespace-nowrap font-display text-base font-semibold leading-snug">
              <span className="max-w-full shrink-0 truncate">{name}</span>
              {from && <span className="min-w-0 truncate font-normal text-[var(--text-secondary)]">{from}</span>}
            </span>
            <span className="block truncate text-[13px] leading-snug text-[var(--text-tertiary)]">
              {item.change > 0 && (
                <span className="font-semibold text-[var(--warning)]">
                  {t("lineups.toChange")}
                  {/* Counted over every match, so the row's own "0/3" may be a part of it. */}
                  {item.change !== item.effect?.judged && <span className="font-mono"> 0/{item.change}</span>} ·{" "}
                </span>
              )}
              {facts.join(" · ")}
            </span>
          </span>
          {!roster && icons.length > 0 && (
            <span className="flex shrink-0 gap-1 max-sm:hidden">
              {more > 0 && <span className="self-end font-mono text-xs leading-none text-[var(--text-tertiary)]">+{more}</span>}
              {icons.map((x) => (
                <span key={`${x.matchId}|${x.steamId}|${x.tick}`} title={`R${x.round}: ${t(VERDICT_KEY[x.verdict])}`} className="grid w-6 justify-items-center gap-0.5 font-mono text-xs leading-none text-[var(--text-tertiary)]">
                  <ThrowIcon type={item.type} verdict={x.verdict} />R{x.round}
                </span>
              ))}
            </span>
          )}
          {!item.effect && !roster && item.throws.length > 0 && <span className="shrink-0 font-mono text-[15px] font-semibold tabular-nums text-[var(--text-secondary)] sm:hidden">{item.throws.length}×</span>}
          {item.effect && (
            <span className={cn("w-8 shrink-0 text-right font-mono text-[15px] font-semibold tabular-nums", item.change > 0 && "text-[var(--warning)]")} aria-label={t("lineups.effect", item.effect)}>
              {item.effect.worked}/{item.effect.judged}
            </span>
          )}
          {item.inSet && !roster && <ListChecks className="h-4 w-4 shrink-0 text-[var(--accent-hover)]" role="img" aria-label={t("lineups.inSet")} />}
          {item.mastered && <GraduationCap className="h-4 w-4 shrink-0 text-[var(--good)]" role="img" aria-label={t("lineups.unmarkMastered")} />}
          <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 max-sm:-mr-1 text-[var(--text-tertiary)] transition-transform", open && "rotate-180")} />
          </span>
          {roster && <RosterCells item={item} roster={roster} />}
        </button>
        {open && (
          <div className={shutOnPhone ? "max-sm:hidden" : undefined}>
            <LineupDetail item={item} no={no} ctx={ctx} hidePlayers={roster != null} />
          </div>
        )}
      </div>
    </li>
  );
}

/** Who can throw it (`knowsIt`): a tick. How well it works is the "2/3" below, never the colour of the cell. */
function RosterCells({ item, roster }: { item: LineupItem; roster: Array<{ steamId: string; name: string }> }) {
  const t = useT();
  // One player: the same number is in the row.
  const rated = item.players.filter((x) => x.effect).length > 1;
  return (
    <span className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(52px,1fr))] gap-1">
      {roster.map((p) => {
        const player = item.players.find((x) => x.steamId === p.steamId);
        const n = player?.n ?? 0;
        const known = player?.knows ?? false;
        return (
          <span key={p.steamId} className={cn("grid min-w-0 justify-items-center gap-1 rounded-md px-1 py-1 sm:py-1.5", known ? "bg-[var(--surface-4)]" : "bg-[var(--surface-2)]")}>
            <span className={cn("max-w-full truncate text-xs", known ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>{p.name}</span>
            <span className="flex items-center gap-1.5">
              <b className={cn("font-mono text-sm font-semibold leading-none", n === 0 && "text-[var(--text-tertiary)]")}>{n > 0 ? `${n}×` : "–"}</b>
              {known ? (
                <Check className="h-3.5 w-3.5" role="img" aria-label={t("lineups.knows")} />
              ) : n < KNOWS_FROM && (
                <span aria-hidden className="flex gap-0.5 max-sm:hidden">
                  {Array.from({ length: KNOWS_FROM }, (_, i) => (
                    <i key={i} className={cn("h-1 w-2 rounded-full", i < n ? "bg-[var(--text-secondary)]" : "bg-[var(--surface-4)]")} />
                  ))}
                </span>
              )}
            </span>
            {rated && (
              <span className="font-mono text-xs leading-none text-[var(--text-tertiary)]" aria-label={player?.effect ? t("lineups.effect", player.effect) : undefined}>
                {player?.effect ? `${player.effect.worked}/${player.effect.judged}` : "\u00a0"}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
