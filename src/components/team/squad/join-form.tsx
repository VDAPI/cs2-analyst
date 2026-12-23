"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, InfoPopover, UserAvatar, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

export interface JoinPlayer {
  key: string;
  name: string;
  image: string | null;
  /** A player listed without an account, whom the visitor may be. */
  steamId: string | null;
}

/** The invitation's roster and its one button. Tapping your own nick settles who you are in demos. */
export function JoinForm({ code, players, preset }: { code: string; players: JoinPlayer[]; /** Who the visitor most likely is. */ preset: string | null }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [me, setMe] = useState(preset);
  const [busy, setBusy] = useState(false);
  const mine = players.find((p) => p.steamId !== null && p.steamId === me);

  async function join() {
    setBusy(true);
    const res = await fetch("/api/teams/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, ...(mine?.steamId ? { steamId: mine.steamId } : {}) }),
    }).catch(() => null);
    if (res?.ok) {
      const { id, known } = (await res.json()) as { id: string; known: boolean };
      // Still a stranger to the demos: the roster asks who they are.
      router.push(known ? `/team/${id}` : `/team/${id}/settings`);
      router.refresh();
      return;
    }
    setBusy(false);
    toast({ title: t(res?.status === 429 ? "team.joinTooMany" : "common.error"), variant: "error" });
    // The link, the free places or the visitor's teams changed meanwhile: the page says which.
    if (res && res.status !== 429) router.refresh();
  }

  return (
    <>
      <ul className="border-t border-[var(--border)]">
        {players.map((p) => (
          <li key={p.key} className="flex min-h-14 items-center gap-3 border-b border-[var(--border)] px-4 sm:px-6">
            <UserAvatar name={p.name} image={p.image} size="sm" />
            <span className="min-w-0 flex-1 truncate font-display text-base font-semibold">{p.name}</span>
            {p.steamId && (
              <button
                type="button"
                aria-pressed={me === p.steamId}
                aria-label={`${t("teamSquad.join.itsMe")}: ${p.name}`}
                onClick={() => setMe(me === p.steamId ? null : p.steamId)}
                className="h-9 shrink-0 rounded-md border border-[var(--border-hover)] px-3 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent)] aria-pressed:text-[var(--on-accent)] pointer-coarse:h-11"
              >
                {t("teamSquad.join.itsMe")}
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-3 px-4 py-5 sm:px-6">
        <Button type="button" variant="cta" size="lg" className="w-full min-w-0" disabled={busy} onClick={() => void join()}>
          <span className="truncate">{busy ? t("team.joining") : mine ? t("teamSquad.join.joinAs", { name: mine.name }) : t("team.join")}</span>
        </Button>
        <div className="flex items-center justify-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
          {t("teamSquad.join.seen")}
          <InfoPopover label={t("teamSquad.join.seen")}>{t("teamSquad.join.seenBody")}</InfoPopover>
        </div>
      </div>
    </>
  );
}
