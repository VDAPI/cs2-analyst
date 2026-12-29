"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { LiveStripRow } from "@/lib/live/strip";
import { cn } from "@/lib/utils/cn";
import { LiveDot } from "./live-dot";

/** Only on a visible tab, and at once when it comes back. */
const REFRESH_MS = 25_000;

/** "kuba prowadzi · Mirage [Dołącz]", kept up to date without the rest of the page. */
export function LiveStripRows({ teamId, matchId, initial }: { teamId: string; matchId?: string; initial: LiveStripRow[] }) {
  const t = useT();
  const [rows, setRows] = useState(initial);

  useEffect(() => {
    const url = `/api/teams/${teamId}/live${matchId ? `?match=${matchId}` : ""}`;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = new AbortController();
    const wait = () => {
      clearTimeout(timer);
      if (!document.hidden && !stop.signal.aborted) timer = setTimeout(() => void refresh(), REFRESH_MS);
    };
    const refresh = async () => {
      clearTimeout(timer);
      try {
        const res = await fetch(url, { signal: stop.signal });
        // No longer in the team (or signed out): nothing to join, nothing to ask for.
        if (res.status === 404) return setRows([]);
        if (res.ok) setRows(((await res.json()) as { sessions: LiveStripRow[] }).sessions);
      } catch {
        // Offline: what is on the screen stays until the next time.
      }
      wait();
    };
    const onVisibility = () => (document.hidden ? clearTimeout(timer) : void refresh());
    wait();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [teamId, matchId]);

  return rows.map((s) => (
    <div
      key={s.matchId}
      role="status"
      className={cn(
        "flex min-h-14 animate-fade-in items-center gap-3 rounded-xl border border-[var(--border-active)] bg-[var(--surface-3)] py-1.5 pl-4 pr-1.5 text-sm",
        // The match's own page starts with a frame pulled up to the edge (Studio): without this it lies on the strip.
        matchId && "mb-8 md:mb-10"
      )}
    >
      <LiveDot />
      <span className="min-w-0 flex-1 truncate">
        {t("replay2d.live.leads", { name: s.leader })}
        {!matchId && <span className="text-[var(--text-secondary)]"> · {s.map}</span>}
      </span>
      <Link href={`/replay/${s.matchId}?live=1`} className={buttonVariants({ variant: "primary" })}>
        {t("replay2d.live.join")}
      </Link>
    </div>
  ));
}
