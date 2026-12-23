"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

/** "Helpful / not helpful" on one piece of advice; a second click clears the rating (S15). */
export function FeedbackButtons({
  type,
  context,
  initial,
  onRated,
}: {
  type: string;
  /** "match:<matchId>" or "plan:<weekStart>:<steamId>". */
  context: string;
  initial: boolean | null;
  /** The screen says itself what the rating does, instead of the toast; called at once, and again with the old rating if saving fails. */
  onRated?: (helpful: boolean | null) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [value, setValue] = useState<boolean | null>(initial);
  const [busy, setBusy] = useState(false);

  async function rate(helpful: boolean) {
    const next = value === helpful ? null : helpful;
    const prev = value;
    setValue(next);
    onRated?.(next);
    setBusy(true);
    try {
      const res = await fetch("/api/coach/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, context, helpful: next }),
      });
      if (!res.ok) throw new Error(String(res.status));
      if (!onRated && next !== null) toast({ title: t("coach.feedbackThanks"), description: t("coach.feedbackHint"), variant: "success" });
    } catch {
      setValue(prev);
      onRated?.(prev);
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  const btn = (helpful: boolean) => {
    const active = value === helpful;
    const Icon = helpful ? ThumbsUp : ThumbsDown;
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => rate(helpful)}
        aria-pressed={active}
        aria-label={helpful ? t("coach.helpful") : t("coach.notHelpful")}
        title={helpful ? t("coach.helpful") : t("coach.notHelpful")}
        className={cn(
          "inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs transition-colors max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11 focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none",
          active
            ? helpful
              ? "border-[var(--good)] bg-[var(--good-muted)] text-[var(--good)]"
              : "border-[var(--text-secondary)] bg-[var(--surface-3)] text-[var(--text-primary)]"
            : "border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
        )}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </button>
    );
  };

  return (
    <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label={t("coach.feedbackHint")}>
      {btn(true)}
      {btn(false)}
    </div>
  );
}
