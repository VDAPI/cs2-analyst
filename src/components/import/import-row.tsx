"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2 } from "lucide-react";
import { MapThumb } from "@/components/match";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { formatDateTime } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import type { ImportState } from "@/lib/import/status";

const REFRESH_MS = 10_000;

/** Keeps the list current while something is being analysed (visible tab only). */
export function useRefreshWhile(active: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [active, router]);
}

/** Map, score, time and lineup: the left part of a match row. */
export function MatchInfo({
  map,
  score,
  won,
  date,
  lineup,
}: {
  map: string;
  score: string;
  won: boolean | null;
  date: string;
  lineup: number | null;
}) {
  const t = useT();
  return (
    <span className="relative flex min-w-0 flex-1 items-center gap-3 text-sm">
      <MapThumb map={map} size="sm" />
      <span className="min-w-0">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-semibold text-[var(--text-primary)]">{mapDisplayName(map)}</span>
          <span className={cn("font-mono tabular-nums", won ? "text-[var(--accent-2)]" : "text-[var(--text-secondary)]")}>
            {score}
          </span>
          {won !== null && <span className="sr-only">{t(won ? "addMatches.won" : "addMatches.lost")}</span>}
        </span>
        <span className="block text-xs text-[var(--text-tertiary)]">
          <span className="whitespace-nowrap font-mono tabular-nums">{formatDateTime(date)}</span>
          {lineup !== null && (
            <span className="ml-2 whitespace-nowrap text-[var(--accent-hover)]">{t("addMatches.lineup", { n: lineup })}</span>
          )}
        </span>
      </span>
    </span>
  );
}

/** "Report", "analysing…" or a teammate's analysis; nothing for a match that still can be sent (`FailureNote` says why one failed). */
export function StateLink({ state }: { state: ImportState }) {
  const t = useT();
  if (state.kind === "running") {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)]">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        {t("addMatches.running")}
      </span>
    );
  }
  if (state.kind === "done" || state.kind === "teammate") {
    return (
      <Link
        href={state.href}
        className="inline-flex min-h-11 flex-col items-end justify-center rounded-lg text-sm font-semibold text-[var(--accent-hover)] hover:underline"
      >
        <span className="inline-flex items-center gap-0.5">
          {t(state.kind === "done" ? "addMatches.report" : "addMatches.analysis")}
          <ChevronRight className="h-4 w-4" aria-hidden />
        </span>
        {state.kind === "teammate" && state.by && (
          <span className="max-w-28 truncate text-xs font-normal text-[var(--text-tertiary)]">
            {t("addMatches.by", { name: state.by })}
          </span>
        )}
      </Link>
    );
  }
  return null;
}

/** Why the last analysis failed, on its own line under the row (the row wraps). */
export function FailureNote({ state, className }: { state: ImportState; className?: string }) {
  const t = useT();
  if (state.kind !== "failed") return null;
  return <p className={cn("basis-full text-xs text-[var(--mistake)]", className)}>{t(`queue.failure.${state.reason}`)}</p>;
}

/** "3 of 10 left", nothing on an unlimited plan. */
export function LimitLeft({ remaining, limit }: { remaining: number; limit: number }) {
  const t = useT();
  if (!Number.isFinite(limit)) return null;
  const text = t("addMatches.left", { n: remaining, limit });
  return remaining > 0 ? (
    <span className="font-mono text-sm tabular-nums text-[var(--text-secondary)]">{text}</span>
  ) : (
    <Link
      href="/pricing"
      className="inline-flex min-h-11 items-center font-mono text-sm tabular-nums text-[var(--warning)] hover:underline"
    >
      {text}
      <ChevronRight className="h-4 w-4" aria-hidden />
    </Link>
  );
}
