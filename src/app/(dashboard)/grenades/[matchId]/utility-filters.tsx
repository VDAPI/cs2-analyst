"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { GrenadeIcon, VerdictBar } from "@/components/maps/utility-icons";
import { wasteOf, type Tally, type UtilityEvent } from "@/components/maps/utility-targets";
import { Segmented, ToolSelect } from "@/components/tools/segmented";
import { GRENADE_STYLE } from "@/lib/canvas/palette";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

export const FILTER_TYPES = ["SMOKE", "FLASH", "HE", "MOLOTOV"] as const;
export type FilterType = (typeof FILTER_TYPES)[number];

export interface PlayerInfo {
  steamId: string;
  name: string;
  /** Side the player's team finished on. */
  team: "CT" | "T";
  kills: number;
}

export interface UtilityFilter {
  /** Grenade types switched off. */
  hidden: readonly FilterType[];
  side: "all" | "CT" | "T";
  round: number | null;
  /** "all", "team:CT", "team:T" (the side a team finished on) or a SteamID. */
  who: string;
}

/** Nothing narrowed down but the lineup: two teams in one number would say nothing about either. */
export const homeFilter = (home: "CT" | "T"): UtilityFilter => ({ hidden: [], side: "all", round: null, who: `team:${home}` });

export function passes(e: UtilityEvent, f: UtilityFilter, teamOf: Map<string, "CT" | "T">, ignorePlayer = false): boolean {
  if ((f.hidden as readonly string[]).includes(e.type)) return false;
  // A decoy has no switch: it shows while nothing is narrowed to some types.
  if (e.type === "DECOY" && f.hidden.length > 0) return false;
  if (f.side !== "all" && e.side !== f.side) return false;
  if (f.round != null && e.round !== f.round) return false;
  if (f.who === "all") return true;
  if (f.who.startsWith("team:")) return teamOf.get(e.steamId) === f.who.slice(5);
  return ignorePlayer ? teamOf.get(e.steamId) === teamOf.get(f.who) : e.steamId === f.who;
}

interface Props {
  filter: UtilityFilter;
  onChange: (next: UtilityFilter) => void;
  waste: boolean;
  onWaste: (waste: boolean) => void;
  /** Result of each type under every filter but the types themselves. */
  results: Record<FilterType, Tally>;
  players: PlayerInfo[];
  rounds: number;
  /** The lineup the screen opens on; listed first. */
  home: "CT" | "T";
  teamNames: Record<"CT" | "T", string>;
}

export function UtilityFilters({ filter, onChange, waste, onWaste, results, players, rounds, home, teamNames }: Props) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const active = [filter.side !== "all", filter.round != null, filter.who !== `team:${home}`].filter(Boolean).length;
  const toggle = (type: FilterType) =>
    onChange({ ...filter, hidden: filter.hidden.includes(type) ? filter.hidden.filter((x) => x !== type) : [...filter.hidden, type] });
  const teams = (["CT", "T"] as const).map((side) => ({ side, list: players.filter((p) => p.team === side) })).filter((x) => x.list.length > 0);
  teams.sort((a, b) => Number(b.side === home) - Number(a.side === home));

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-[var(--border)] px-3 py-2 sm:px-5 @[60rem]/studio:flex">
      <Segmented<"all" | "waste">
        label={t("grenadesView.show")}
        value={waste ? "waste" : "all"}
        onChange={(v) => onWaste(v === "waste")}
        options={[
          { value: "all", label: t("grenadesView.showAll") },
          { value: "waste", label: t("grenadesView.waste") },
        ]}
        className="pointer-coarse:[&_button]:min-h-11"
      />
      <div role="group" aria-label={t("grenadesView.types")} className="col-span-2 row-start-2 grid grid-cols-4 gap-1.5 @[60rem]/studio:flex">
        {FILTER_TYPES.map((type) => {
          const off = filter.hidden.includes(type);
          const r = results[type];
          // Smokes get no verdict: only how many there were.
          const smoke = type === "SMOKE";
          const idle = waste && smoke;
          const done = waste ? wasteOf(r) : r.worked;
          return (
            <button
              key={type}
              type="button"
              aria-pressed={!off}
              aria-label={`${GRENADE_STYLE[type].label}: ${smoke ? r.neutral : t(waste ? "grenadesView.typeWaste" : "grenadesView.typeWorked", { n: done, of: r.judged })}${!smoke && r.neutral > 0 ? `, +${r.neutral} ${t("grenadesView.neutral")}` : ""}`}
              title={!smoke && r.neutral > 0 ? `${GRENADE_STYLE[type].label}, +${r.neutral} ${t("grenadesView.neutral")}` : GRENADE_STYLE[type].label}
              onClick={() => toggle(type)}
              disabled={idle}
              className={cn(
                "flex h-10 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-2 font-mono text-sm tabular-nums transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 @[60rem]/studio:min-w-20",
                off || idle
                  ? "border-[var(--border)] text-[var(--text-tertiary)] opacity-60"
                  : "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
              )}
            >
              <span className="flex items-center gap-1.5 leading-none">
                <GrenadeIcon type={type} />
                <span>
                  {smoke ? (
                    r.neutral
                  ) : (
                    <>
                      <b className="font-semibold">{done}</b>
                      <span className="text-[var(--text-secondary)]">/{r.judged}</span>
                    </>
                  )}
                </span>
              </span>
              {!smoke && (
                <span className="flex w-full items-center justify-center gap-1.5">
                  {r.judged > 0 && <VerdictBar {...r} waste={waste} className="!h-1 flex-1" />}
                  {r.neutral > 0 && <span className="text-xs leading-none text-[var(--text-secondary)]">+{r.neutral}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="grenade-filters"
        onClick={() => setOpen(!open)}
        className={cn(
          "flex h-10 items-center gap-2 rounded-lg border px-3 text-sm font-semibold focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 @[60rem]/studio:hidden",
          active > 0 ? "border-[var(--accent)] text-[var(--text-primary)]" : "border-[var(--border)] text-[var(--text-secondary)]"
        )}
      >
        <SlidersHorizontal aria-hidden className="h-4 w-4" />
        <span className="max-[419px]:sr-only">{t("grenadesView.filters")}</span>
        {active > 0 && <span className="font-mono">{active}</span>}
      </button>
      <div
        id="grenade-filters"
        className={cn("col-span-2 gap-2 sm:grid-cols-3 @[60rem]/studio:ml-auto @[60rem]/studio:flex", open ? "grid" : "hidden")}
      >
        <Segmented<UtilityFilter["side"]>
          label={t("grenadesView.side")}
          value={filter.side}
          onChange={(side) => onChange({ ...filter, side })}
          options={[
            { value: "all", label: t("grenadesView.bothSides") },
            { value: "CT", label: "CT", tone: "ct" },
            { value: "T", label: "T", tone: "t" },
          ]}
          className="pointer-coarse:[&_button]:min-h-11"
        />
        <ToolSelect
          aria-label={t("grenadesView.round")}
          value={filter.round ?? "all"}
          onChange={(e) => onChange({ ...filter, round: e.target.value === "all" ? null : Number(e.target.value) })}
          className="h-10 pointer-coarse:h-11 @[60rem]/studio:w-32"
        >
          <option value="all">{t("grenadesView.allRounds", { n: rounds })}</option>
          {Array.from({ length: rounds }, (_, i) => (
            <option key={i} value={i + 1}>
              {t("studio.round", { nr: i + 1 })}
            </option>
          ))}
        </ToolSelect>
        <ToolSelect
          aria-label={t("grenadesView.who")}
          value={filter.who}
          onChange={(e) => onChange({ ...filter, who: e.target.value })}
          className="h-10 pointer-coarse:h-11 @[60rem]/studio:w-44"
        >
          {teams.map(({ side, list }) => (
            <optgroup key={side} label={teamNames[side]}>
              <option value={`team:${side}`}>{teamNames[side]}</option>
              {list.map((p) => (
                <option key={p.steamId} value={p.steamId}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="all">{t("grenadesView.everyone")}</option>
        </ToolSelect>
      </div>
    </div>
  );
}
