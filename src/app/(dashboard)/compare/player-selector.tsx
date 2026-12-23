"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, Users, X } from "lucide-react";
import { Button, EmptyState, InitialsAvatar, Input } from "@/components/ui";
import { StartActions } from "@/components/onboarding/getting-started";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { PLAYER_COLORS } from "./player-colors";

/** One row of the list, already formatted in the reader's language. */
export interface PlayerOption {
  steamId: string;
  name: string;
  matches: string;
  rating: string;
  kd: string;
  /** Latest match: "Mirage, 22 gru". */
  seen: string;
}

/** Players rendered at once; the search looks through all of them. */
const PAGE = 48;
type Slots = [string | null, string | null];

/**
 * Two slots and the players of the viewer's demos, latest seen first. The
 * second pick opens the comparison at once.
 */
export function PlayerSelector({ players, initial }: { players: PlayerOption[]; initial: Slots }) {
  const t = useT();
  const router = useRouter();
  const [opening, startOpening] = useTransition();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [slots, setSlots] = useState<Slots>(initial);

  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? players.filter((p) => p.name.toLowerCase().includes(q)) : players;
  }, [players, query]);

  if (players.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={t("raport.porownanie.emptyTitle")}
        description={t("raport.porownanie.emptyText")}
        action={<StartActions faceit={false} />}
      />
    );
  }

  const clear = (i: 0 | 1) => setSlots((s) => (i === 0 ? [null, s[1]] : [s[0], null]));

  function pick(steamId: string) {
    const taken = slots.indexOf(steamId);
    if (taken >= 0) return clear(taken as 0 | 1);
    const next: Slots = slots[0] ? [slots[0], steamId] : [steamId, slots[1]];
    setSlots(next);
    if (next[0] && next[1]) startOpening(() => router.push(`/compare/${next[0]}/vs/${next[1]}`));
  }

  return (
    <div className="space-y-4" aria-busy={opening}>
      <div className="grid grid-cols-2 gap-2 md:gap-4">
        {([0, 1] as const).map((i) => {
          const player = players.find((p) => p.steamId === slots[i]);
          const next = !player && (i === 0 || slots[0] != null);
          return (
            <div
              key={i}
              className={cn(
                "flex min-h-16 min-w-0 items-center gap-3 rounded-xl border py-2 pl-3",
                player ? "border-[var(--border)] bg-[var(--surface-1)]" : "border-dashed pr-3",
                next ? "border-[var(--border-active)] bg-[var(--accent-muted)]" : "border-[var(--border)]"
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs text-[var(--text-tertiary)]">{t("raport.porownanie.slot", { n: i + 1 })}</p>
                <p
                  className="truncate font-display text-base font-semibold md:text-lg"
                  style={{ color: player ? PLAYER_COLORS[i === 0 ? "p1" : "p2"] : "var(--text-secondary)" }}
                >
                  {player?.name ?? t("raport.porownanie.slotEmpty")}
                </p>
              </div>
              {player &&
                (opening ? (
                  <Loader2 className="mr-3 h-4 w-4 shrink-0 animate-spin text-[var(--text-tertiary)]" aria-hidden />
                ) : (
                  <button
                    type="button"
                    onClick={() => clear(i)}
                    aria-label={t("raport.porownanie.slotClear", { name: player.name })}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                ))}
            </div>
          );
        })}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-tertiary)]" aria-hidden />
        <Input
          type="search"
          placeholder={t("raport.porownanie.search")}
          aria-label={t("raport.porownanie.search")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
          className="min-h-11 pl-10"
        />
      </div>

      {found.length === 0 ? (
        <p className="py-10 text-center text-sm text-[var(--text-tertiary)]">{t("raport.porownanie.noResults")}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {found.slice(0, shown).map((p) => {
            const slot = slots.indexOf(p.steamId);
            return (
              <li key={p.steamId} className="min-w-0">
                <button
                  type="button"
                  aria-pressed={slot >= 0}
                  disabled={opening}
                  onClick={() => pick(p.steamId)}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] disabled:opacity-60",
                    slot >= 0
                      ? "border-[var(--border-active)] bg-[var(--accent-muted)]"
                      : "border-[var(--border)] bg-[var(--surface-1)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-2)]"
                  )}
                >
                  <InitialsAvatar name={p.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-[var(--text-primary)]">{p.name}</span>
                    <span className="block truncate text-xs text-[var(--text-tertiary)]">{p.seen}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs text-[var(--text-tertiary)]">
                    <span className="block">
                      <span className="font-mono text-[13px] text-[var(--text-primary)]">{p.rating}</span> {t("raport.porownanie.rating")}
                    </span>
                    <span className="block">
                      <span className="font-mono">{p.kd}</span> {t("raport.porownanie.kd")} · {p.matches}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {found.length > shown && (
        <Button variant="secondary" className="w-full" onClick={() => setShown((n) => n + PAGE)}>
          {t("raport.porownanie.showMore")}
        </Button>
      )}
    </div>
  );
}
