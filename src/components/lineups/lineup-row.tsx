"use client";

import { Check, ChevronDown, ListChecks } from "lucide-react";
import { GrenadeIcon } from "@/components/maps/utility-icons";
import { useT } from "@/lib/i18n/client";
import { isRated, KNOWS_FROM } from "@/lib/lineups/view";
import { cn } from "@/lib/utils/cn";
import { LineupDetail, type DetailContext } from "./lineup-detail";
import { wayKey } from "./stand-tile";
import { VERDICT_KEY, type LineupItem } from "./types";

const TYPE_NAME = { SMOKE: "Smoke", FLASH: "Flash", HE: "HE", MOLOTOV: "Molotov", DECOY: "Decoy" };
const MAX_ICONS = 5;

/** One lineup: what, from where, who, and each throw with its result. Opens its detail in place. */
export function LineupRow({ id, item, open, onToggle, ctx, roster }: { id: string; item: LineupItem; open: boolean; onToggle: () => void; ctx: DetailContext; roster?: Array<{ steamId: string; name: string }> }) {
  const t = useT();
  const names = item.players.map((p) => p.name);
  const facts = [
    !roster && names.length > 0 && (names.length > 2 ? `${names[0]} +${names.length - 1}` : names.join(" + ")),
    item.way ? t(wayKey(item.way.technique, item.setpos != null)) : item.techniques.length > 1 ? t("lineups.ways", { n: item.techniques.length }) : t("lineups.otherStart"),
    item.total.throws > item.throws.length ? t("lineups.samples", { n: item.total.throws, matches: item.total.matches }) : item.total.matches > 1 && t("lineups.inMatches", { n: item.total.matches }),
    item.pros ? t("lineups.pros", { n: item.pros }) : null,
    item.own && t("lineups.ownOnly"),
  ].filter(Boolean);
  const from = item.from && item.from !== item.to ? t("lineups.from", { place: item.from }) : null;
  const icons = item.throws.slice(-MAX_ICONS);
  return (
    <li id={id} className={cn("scroll-mt-20 border-b border-[var(--border)] last:border-b-0", open && "bg-[var(--accent-muted)] shadow-[inset_3px_0_var(--accent-hover)]")}>
      <div className="px-3 sm:px-5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="block w-full py-2 text-left focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
        >
          <span className="flex min-h-10 min-w-0 items-center gap-2 sm:gap-3">
          <GrenadeIcon type={item.type} className="h-5 w-5 text-[var(--text-secondary)]" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-base font-semibold leading-snug">
              {TYPE_NAME[item.type]} {item.to}
              {from && <span className="font-normal text-[var(--text-secondary)] max-sm:hidden"> {from}</span>}
            </span>
            <span className="block truncate text-[13px] leading-snug text-[var(--text-tertiary)]">
              {item.change && <span className="font-semibold text-[var(--warning)]">{t("lineups.toChange")} · </span>}
              {from && <span className="sm:hidden">{from} · </span>}
              {facts.join(" · ")}
            </span>
          </span>
          {!roster && icons.length > 0 && (
            <span className="flex shrink-0 sm:gap-1">
              {icons.map((x, i) => (
                <span key={`${x.matchId}|${x.steamId}|${x.tick}`} title={`R${x.round}: ${t(VERDICT_KEY[x.verdict])}`} className={cn("grid w-6 justify-items-center gap-0.5 font-mono text-xs leading-none text-[var(--text-tertiary)]", icons.length - i > 3 && "max-sm:hidden")}>
                  <GrenadeIcon type={item.type} verdict={x.verdict} />R{x.round}
                </span>
              ))}
            </span>
          )}
          {item.effect && (
            <span className={cn("w-8 shrink-0 text-right font-mono text-[15px] font-semibold tabular-nums", item.change && "text-[var(--warning)]")} aria-label={t("lineups.effect", item.effect)}>
              {item.effect.worked}/{item.effect.judged}
            </span>
          )}
          {item.inSet && !roster && <ListChecks className="h-4 w-4 shrink-0 text-[var(--accent-hover)]" role="img" aria-label={t("lineups.inSet")} />}
          {item.mastered && <Check className="h-4 w-4 shrink-0 text-[var(--good)]" role="img" aria-label={t("lineups.unmarkMastered")} />}
          <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0 max-sm:-mr-1 text-[var(--text-tertiary)] transition-transform", open && "rotate-180")} />
          </span>
          {roster && <RosterCells item={item} roster={roster} />}
        </button>
        {open && <LineupDetail item={item} ctx={ctx} hidePlayers={roster != null} />}
      </div>
    </li>
  );
}

/** How many times each player threw it; green when they can: three throws or more, and it works. */
function RosterCells({ item, roster }: { item: LineupItem; roster: Array<{ steamId: string; name: string }> }) {
  return (
    <span className="mt-1.5 grid grid-cols-[repeat(auto-fit,minmax(52px,1fr))] gap-1">
      {roster.map((p) => {
        const player = item.players.find((x) => x.steamId === p.steamId);
        const n = player?.n ?? 0;
        const known = player?.knows ?? false;
        return (
          <span key={p.steamId} className={cn("grid min-w-0 justify-items-center gap-1 rounded-md px-1 py-1.5", known ? "bg-[var(--good)]/10" : "bg-[var(--surface-2)]")}>
            <span className="max-w-full truncate text-xs text-[var(--text-secondary)]">{p.name}</span>
            <span className="flex items-center gap-1.5">
              <b className={cn("font-mono text-sm font-semibold leading-none", known ? "text-[var(--good)]" : n === 0 && "text-[var(--text-tertiary)]")}>{n > 0 ? `${n}×` : "–"}</b>
              {/* The way to "can throw it"; a smoke has none, it is never judged. */}
              {isRated(item.type) && (
                <span aria-hidden className="flex gap-0.5 max-sm:hidden">
                  {Array.from({ length: KNOWS_FROM }, (_, i) => (
                    <i key={i} className={cn("h-1 w-2 rounded-full", i < n ? (known ? "bg-[var(--good)]" : "bg-[var(--text-secondary)]") : "bg-[var(--surface-4)]")} />
                  ))}
                </span>
              )}
            </span>
          </span>
        );
      })}
    </span>
  );
}
