"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useT } from "@/lib/i18n/client";

/** Whose training is on screen; only shown when the demos hold more than one candidate. */
export function PlayerPicker({ players, value }: { players: Array<{ steamId: string; name: string; href: string }>; value: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <select
      aria-label={t("trening.player")}
      value={value}
      disabled={pending}
      onChange={(e) => {
        const next = players.find((p) => p.steamId === e.target.value);
        if (next) start(() => router.push(next.href));
      }}
      className="min-h-11 max-w-[45vw] truncate rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--border-hover)] disabled:opacity-60 sm:min-h-10 sm:max-w-[220px]"
    >
      {players.map((p) => (
        <option key={p.steamId} value={p.steamId}>
          {p.name}
        </option>
      ))}
    </select>
  );
}
