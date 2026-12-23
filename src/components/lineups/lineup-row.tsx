"use client";

import { Check, ChevronDown, GraduationCap, ListChecks } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { TFunction } from "@/lib/i18n/translate";
import { KNOWS_FROM } from "@/lib/lineups/view";
import { cn } from "@/lib/utils/cn";
import { LineupDetail, type DetailContext } from "./lineup-detail";
import { LineupMark, ThrowIcon } from "./lineup-mark";
import { aimOf, wayKey } from "./stand-tile";
import { TYPE_NAME, VERDICT_KEY, type LineupItem } from "./types";

/** Throws shown in a row, the latest ones; "+4" says how many more there are. */
const maxIcons = (item: LineupItem) => (item.effect ? 3 : 4);
/** A phone keeps room for the name, more so next to a result. */
const maxIconsPhone = (item: LineupItem) => (item.effect ? 2 : 3);

const who = (item: LineupItem) => (item.players.length > 2 ? `${item.players[0].name} +${item.players.length - 1}` : item.players.map((p) => p.name).join(" + "));
const how = (item: LineupItem, t: TFunction) => (item.way ? t(wayKey(item.way.technique, item.setpos != null)) : item.techniques.length > 1 ? t("lineups.ways", { n: item.techniques.length }) : t("lineups.otherStart"));

/** What may tell a row from another of the same name and start: who, how, how far, how high. With a roster the names are below. */
export const rowFacts = (item: LineupItem, t: TFunction, roster: boolean): string[] => [roster ? "" : who(item), how(item, t), item.meters ? t("lineups.flight", { n: item.meters }) : "", item.way ? aimOf(item.way.pitch, t) : ""];

/** One lineup (`no`: its circle on the map, `tag`: what tells it from others of its name): what, from where, who, and each throw with its result. Opens its detail in place. */
export function LineupRow({ id, no, tag, item, open, onToggle, ctx, roster }: { id: string; no: number; tag?: string; item: LineupItem; open: boolean; onToggle: () => void; ctx: DetailContext; roster?: Array<{ steamId: string; name: string }> }) {
  const t = useT();
  const facts = [
    how(item, t),
    !roster && who(item),
    item.total.throws > item.throws.length ? t("lineups.samples", { n: item.total.throws, matches: item.total.matches }) : item.total.matches > 1 && t("lineups.inMatches", { n: item.total.matches }),
    item.pros ? t("lineups.pros", { n: item.pros }) : null,
  ].filter((x) => x && !tag?.split(" · ").includes(x));
  const from = item.from && item.from !== item.to ? t("lineups.from", { place: item.from }) : null;
  const apart = [from, tag].filter(Boolean).join(" · ");
  const icons = item.throws.slice(-maxIcons(item));
  const more = item.throws.length - icons.length;
  const morePhone = item.throws.length - Math.min(icons.length, maxIconsPhone(item));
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
              <span className="min-w-0 truncate sm:shrink-0">
                {TYPE_NAME[item.type]} {item.to}
              </span>
              {apart && <span className="min-w-0 truncate font-normal text-[var(--text-secondary)] max-sm:hidden">{apart}</span>}
            </span>
            <span className="block truncate text-[13px] leading-snug text-[var(--text-tertiary)]">
              {item.change > 0 && (
                <span className="font-semibold text-[var(--warning)]">
                  {t("lineups.toChange")}
                  {/* Counted over every match, so the row's own "0/3" may be a part of it. */}
                  {item.change !== item.effect?.judged && <span className="font-mono"> 0/{item.change}</span>} ·{" "}
                </span>
              )}
              {apart && <span className="text-[var(--text-secondary)] sm:hidden">{apart} · </span>}
              {facts.join(" · ")}
            </span>
          </span>
          {!roster && icons.length > 0 && (
            <span className="flex shrink-0 gap-0.5 sm:gap-1">
              {more > 0 && <span className="self-end font-mono text-xs leading-none text-[var(--text-tertiary)] max-sm:hidden">+{more}</span>}
              {morePhone > 0 && <span className="self-end pr-0.5 font-mono text-xs leading-none text-[var(--text-tertiary)] sm:hidden">+{morePhone}</span>}
              {icons.map((x, i) => (
                <span key={`${x.matchId}|${x.steamId}|${x.tick}`} title={`R${x.round}: ${t(VERDICT_KEY[x.verdict])}`} className={cn("grid w-6 justify-items-center gap-0.5 font-mono text-xs leading-none text-[var(--text-tertiary)]", icons.length - i > maxIconsPhone(item) && "max-sm:hidden")}>
                  <ThrowIcon type={item.type} verdict={x.verdict} />R{x.round}
                </span>
              ))}
            </span>
          )}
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
        {open && <LineupDetail item={item} no={no} ctx={ctx} hidePlayers={roster != null} />}
      </div>
    </li>
  );
}

/** Who repeats it: the same throw three times or more, a tick, unless it is to be changed. Whether it works is the "2/3" below, never the colour of the cell. */
function RosterCells({ item, roster }: { item: LineupItem; roster: Array<{ steamId: string; name: string }> }) {
  const t = useT();
  const rated = roster.some((p) => item.players.some((x) => x.steamId === p.steamId && x.effect));
  return (
    <span className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(52px,1fr))] gap-1">
      {roster.map((p) => {
        const player = item.players.find((x) => x.steamId === p.steamId);
        const n = player?.n ?? 0;
        const known = (player?.knows ?? false) && item.change === 0;
        return (
          <span key={p.steamId} className={cn("grid min-w-0 justify-items-center gap-1 rounded-md px-1 py-1.5", known ? "bg-[var(--surface-4)]" : "bg-[var(--surface-2)]")}>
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
