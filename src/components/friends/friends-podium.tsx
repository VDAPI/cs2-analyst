"use client";

import { UserAvatar } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { formatProgressValue } from "@/lib/progress/format";
import type { BoardMetric } from "@/lib/friends/ranking";
import { cn } from "@/lib/utils/cn";

/** A step nobody stands on yet. */
function EmptyStep({ place, className }: { place: number; className: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex w-24 items-center justify-center rounded-t-lg border border-b-0 border-dashed border-[var(--border-active)] font-mono text-3xl font-semibold text-[var(--text-disabled)] sm:w-28",
        className
      )}
    >
      {place}
    </span>
  );
}

/** A player without friends: the podium waits, with the invite link (`start`) under it. */
export function FriendsPodium({ metric, label, images, start }: { metric: BoardMetric; label: string; images: Record<string, string | null>; start: React.ReactNode }) {
  const t = useT();
  const me = metric.rows.find((r) => r.isMe);
  return (
    <div className="flex grow flex-col items-center justify-center px-3 pb-6 pt-8 sm:px-5 md:py-10">
      <div className="flex w-full max-w-lg items-end justify-center gap-2.5 border-b border-[var(--border)]">
        <EmptyStep place={2} className="h-28" />
        <div className="flex h-40 w-24 flex-col items-center justify-center gap-1.5 rounded-t-lg border-t-[3px] border-[var(--accent)] bg-[var(--accent-muted)] px-1 text-center sm:w-28">
          {me && <UserAvatar name={me.name} image={images[me.userId]} size="md" />}
          <span className="line-clamp-2 text-xs text-[var(--text-secondary)]">{label}</span>
          <span className="whitespace-nowrap font-mono [word-spacing:-0.35em] text-2xl font-bold leading-none text-[var(--text-primary)]">{formatProgressValue(metric, me?.value ?? null)}</span>
        </div>
        <EmptyStep place={3} className="h-24" />
      </div>
      <p className="mt-6 text-center font-display text-2xl font-semibold text-[var(--text-primary)]">{t("friends.emptyTitle")}</p>
      <div className="mt-5 w-full max-w-lg">{start}</div>
    </div>
  );
}
