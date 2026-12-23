"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Star } from "lucide-react";
import { Input, useToast } from "@/components/ui";
import { Segmented, ToolSelect } from "@/components/tools/segmented";
import type { NormSide } from "@/lib/norms/norms";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { useVsParams } from "./vs-pro-params";

/** Open state of a list under a button, which closes on Escape or a press outside `ref`. */
function useDropdown<E extends HTMLElement>() {
  const ref = useRef<E>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { ref, open, setOpen };
}

export type VsMode = "pro" | "rank" | "player";

export interface PlayerOption {
  steamId: string;
  name: string;
  /** "12 meczów · entry" */
  detail: string;
  /** Too few matches to compare with: dimmed, at the end of the list. */
  few: boolean;
}

export interface RankOption {
  value: string;
  label: string;
}

/** A search field appears above this many players. */
const SEARCH_FROM = 8;

const SEGMENT =
  "flex h-8 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[13px] font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] disabled:pointer-events-none disabled:text-[var(--text-disabled)] pointer-coarse:h-11 max-md:h-11";
const segmentTone = (active: boolean) =>
  active
    ? "bg-[var(--accent-muted)] text-[var(--accent-hover)]"
    : "text-[var(--text-tertiary)] hover:bg-[rgba(190,160,255,0.06)] hover:text-[var(--text-secondary)]";

/** Map, side and "compared with whom" (not on the roles tab) of /play-like-pro. Each change updates the URL in place. */
export function PlayFilters({
  map,
  maps,
  side,
  vs,
  proLabel,
  rank,
  ranks,
  players,
  player,
  favorite,
  versus,
}: {
  map: string;
  maps: Array<{ value: string; label: string }>;
  side: NormSide;
  vs: VsMode;
  proLabel: string;
  rank: string;
  ranks: RankOption[];
  /** Empty without pro demos: "Pro" and "Zawodnik" can't be picked then. */
  players: PlayerOption[];
  /** The player "Zawodnik" stands for: the picked one, else the favourite. */
  player: string | null;
  favorite: string | null;
  versus: boolean;
}) {
  const t = useT();
  const { set, pending } = useVsParams();
  const noPros = players.length === 0;

  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-4 px-3 sm:px-5 @[56rem]/studio:flex-nowrap", pending && "opacity-60")} aria-busy={pending}>
      <ToolSelect
        value={map}
        onChange={(e) => set({ map: e.target.value })}
        aria-label={t("vsPro.map")}
        className="h-9 w-auto min-w-0 flex-1 border-transparent bg-[var(--surface-1)] px-1 text-[13px] font-semibold hover:bg-[var(--surface-2)] sm:flex-none"
      >
        {maps.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </ToolSelect>
      <Segmented
        className="rounded-none border-0 bg-transparent p-0 [&>button]:max-md:min-h-11 [&>button]:max-md:min-w-11"
        label={t("vsPro.side")}
        value={side}
        onChange={(v) => set({ side: v })}
        options={[
          { value: "all", label: t("vsPro.both") },
          { value: "T", label: "T", tone: "t" },
          { value: "CT", label: "CT", tone: "ct" },
        ]}
      />
      {versus && <div
        role="group"
        aria-label={t("vsPro.against")}
        className="flex w-full min-w-0 gap-1 max-sm:border-t max-sm:border-[var(--border)] sm:w-auto"
      >
        <button
          type="button"
          disabled={noPros}
          aria-pressed={vs === "pro"}
          onClick={() => set({ vs: "pro" })}
          className={cn(SEGMENT, "flex-auto sm:flex-none", segmentTone(vs === "pro"))}
        >
          {proLabel}
        </button>
        <RankPicker ranks={ranks} rank={rank} active={vs === "rank"} onPick={(r) => set({ vs: "rank", rank: r })} />
        <PlayerPicker players={players} player={player} favorite={favorite} active={vs === "player"} onPick={(id) => set({ vs: "player", pro: id })} />
      </div>}
    </div>
  );
}

/** A choice with a list behind it: the name compares at once, the arrow opens the list. Without `current` the whole button opens it. */
function SplitButton({
  current,
  placeholder,
  arrowLabel,
  active,
  disabled,
  align = "right-0",
  onCurrent,
  children,
}: {
  current: React.ReactNode | null;
  placeholder?: string;
  arrowLabel: string;
  active: boolean;
  disabled?: boolean;
  /** Which edge of the button the list keeps to. */
  align?: string;
  onCurrent: () => void;
  children: (close: () => void) => React.ReactNode;
}) {
  const { ref, open, setOpen } = useDropdown<HTMLDivElement>();
  return (
    <div ref={ref} className="relative flex min-w-0 flex-auto sm:flex-none">
      {current && (
        <button
          type="button"
          aria-pressed={active}
          onClick={onCurrent}
          className={cn(SEGMENT, "flex-1 rounded-r-none pr-1 sm:flex-none", segmentTone(active))}
        >
          {current}
        </button>
      )}
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-label={arrowLabel}
        onClick={() => setOpen(!open)}
        className={cn(SEGMENT, segmentTone(active), current ? "shrink-0 rounded-l-none px-1.5 max-md:min-w-8" : "flex-1")}
      >
        {!current && placeholder}
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform duration-150", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div
          className={cn(
            "absolute top-full z-30 mt-2 w-[min(20rem,calc(100vw-2.5rem))] rounded-xl border border-[var(--border-hover)] bg-[var(--surface-2)] p-1.5 shadow-[var(--shadow-lg)]",
            align
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const OPTION =
  "flex min-h-10 min-w-0 flex-1 items-center justify-between gap-3 rounded-lg text-left text-sm font-semibold hover:text-[var(--accent-hover)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] max-md:min-h-11";

/** The rank to compare with: yours at first, any other from the list. */
function RankPicker({ ranks, rank, active, onPick }: { ranks: RankOption[]; rank: string; active: boolean; onPick: (rank: string) => void }) {
  const t = useT();
  return (
    <SplitButton
      current={<span className="truncate">{ranks.find((r) => r.value === rank)?.label ?? rank}</span>}
      arrowLabel={t("vsPro.pickRank")}
      active={active}
      align="max-sm:left-1/2 max-sm:-translate-x-1/2 sm:right-0 !w-52"
      onCurrent={() => onPick(rank)}
    >
      {(close) => (
        <ul className="max-h-72 overflow-y-auto">
          {ranks.map((r) => (
            <li key={r.value} className={cn("flex rounded-lg", r.value === rank && "bg-[var(--surface-3)]")}>
              <button
                type="button"
                aria-current={r.value === rank ? "true" : undefined}
                onClick={() => {
                  close();
                  onPick(r.value);
                }}
                className={cn(OPTION, "px-3 text-[var(--text-primary)]")}
              >
                {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </SplitButton>
  );
}

/** "Zawodnik": one press compares with the chosen or favourite player, the arrow opens the list with stars. */
function PlayerPicker({
  players,
  player,
  favorite,
  active,
  onPick,
}: {
  players: PlayerOption[];
  player: string | null;
  favorite: string | null;
  active: boolean;
  onPick: (steamId: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const current = players.find((p) => p.steamId === player) ?? null;
  const q = query.trim().toLowerCase();
  const shown = q ? players.filter((p) => p.name.toLowerCase().includes(q)) : players;

  async function toggleFavorite(steamId: string) {
    const next = steamId === favorite ? null : steamId;
    setSaving(true);
    try {
      const res = await fetch("/api/user/favorite-pro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ steamId: next }),
      });
      if (!res.ok) throw new Error(String(res.status));
      toast({ title: next ? t("vsPro.favoriteSaved") : t("vsPro.favoriteCleared"), variant: "success" });
      router.refresh();
    } catch {
      toast({ title: t("vsPro.favoriteFailed"), variant: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SplitButton
      current={
        current && (
          <>
            {current.steamId === favorite && (
              <Star className={cn("h-3.5 w-3.5 shrink-0 fill-current", !active && "text-[var(--warning)]")} aria-hidden />
            )}
            <span className="max-w-[9rem] truncate">{current.name}</span>
          </>
        )
      }
      placeholder={t("vsPro.player")}
      arrowLabel={t("vsPro.pickPlayer")}
      active={active}
      disabled={players.length === 0}
      onCurrent={() => current && onPick(current.steamId)}
    >
      {(close) => (
        <>
          {players.length > SEARCH_FROM && (
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("vsPro.search")}
              aria-label={t("vsPro.search")}
              className="mb-1.5"
            />
          )}
          <ul className="max-h-72 overflow-y-auto">
            {shown.map((p) => {
              const fav = p.steamId === favorite;
              return (
                <li key={p.steamId} className={cn("flex items-center rounded-lg", p.steamId === player && "bg-[var(--surface-3)]")}>
                  <button
                    type="button"
                    disabled={saving}
                    aria-pressed={fav}
                    aria-label={t(fav ? "vsPro.favorite" : "vsPro.setFavorite", { name: p.name })}
                    onClick={() => toggleFavorite(p.steamId)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:text-[var(--warning)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] max-md:h-11 max-md:w-11"
                  >
                    <Star className={cn("h-4 w-4", fav && "fill-[var(--warning)] text-[var(--warning)]")} aria-hidden />
                  </button>
                  <button
                    type="button"
                    data-player={p.steamId}
                    onClick={() => {
                      close();
                      onPick(p.steamId);
                    }}
                    className={cn(OPTION, "pr-2.5", p.few ? "text-[var(--text-tertiary)]" : "text-[var(--text-primary)]")}
                  >
                    <span className="truncate">{p.name}</span>
                    <span className="shrink-0 text-xs font-normal text-[var(--text-tertiary)]">{p.detail}</span>
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="px-3 py-2 text-sm text-[var(--text-tertiary)]">{t("vsPro.noPlayer")}</li>}
          </ul>
        </>
      )}
    </SplitButton>
  );
}
