"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle,
  Clock,
  Download,
  FileText,
  ListOrdered,
  Loader2,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Progress,
  buttonVariants,
  type BadgeProps,
} from "@/components/ui";
import { MapThumb, SourceBadge } from "@/components/match";
import { formatDateTime, formatShortDate } from "@/lib/utils/formatters";
import type { QueueItem, QueueStage } from "@/lib/library";
import { useT } from "@/lib/i18n/client";
import { mapDisplayName } from "@/lib/utils/mapNames";

const STAGE_BADGE: Record<QueueStage, NonNullable<BadgeProps["variant"]>> = {
  queued: "neutral",
  downloading: "default",
  parsing: "default",
  done: "success",
  failed: "error",
};

const STAGE_COLOR: Record<QueueStage, string> = {
  queued: "transparent",
  downloading: "var(--accent)",
  parsing: "var(--accent)",
  done: "var(--good)",
  failed: "var(--mistake)",
};

const ACTIVE: QueueStage[] = ["queued", "downloading", "parsing"];

/** What needs a click first, then what is ready soonest, then the finished ones (newest first). */
function inReadingOrder(items: QueueItem[]): QueueItem[] {
  const group = (i: QueueItem) => (i.stage === "failed" ? 0 : i.stage === "done" ? 2 : 1);
  return [...items].sort(
    (a, b) =>
      group(a) - group(b) || (group(a) === 1 ? (a.readyInS ?? Infinity) - (b.readyInS ?? Infinity) || 0 : 0)
  );
}

function StageIcon({ stage }: { stage: QueueStage }) {
  const cls = "h-3.5 w-3.5 flex-shrink-0";
  if (stage === "done") return <CheckCircle className={cls} aria-hidden />;
  if (stage === "failed") return <AlertCircle className={cls} aria-hidden />;
  if (stage === "downloading") return <Download className={`${cls} animate-pulse`} aria-hidden />;
  if (stage === "parsing") return <Loader2 className={`${cls} animate-spin`} aria-hidden />;
  return <Clock className={cls} aria-hidden />;
}

export function QueueList({ initialItems }: { initialItems: QueueItem[] }) {
  const t = useT();
  const [items, setItems] = useState(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/uploads", { cache: "no-store" });
      if (res.ok) setItems((await res.json()).items);
    } catch {
      // keep the last list; next poll retries
    }
  }, []);

  const hasActive = items.some((i) => ACTIVE.includes(i.stage));
  useEffect(() => {
    if (!hasActive) return;
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, [hasActive, refresh]);

  const act = async (id: string, method: "POST" | "DELETE", path: string) => {
    setBusyId(id);
    setError("");
    try {
      const res = await fetch(path, { method });
      if (!res.ok) setError(t(res.status === 403 ? "queue.limitReached" : "queue.actionFailed"));
      await refresh();
    } catch {
      setError(t("queue.actionFailed"));
    } finally {
      setBusyId(null);
    }
  };

  if (items.length === 0) {
    return (
      <EmptyState
        icon={ListOrdered}
        title={t("queue.emptyTitle")}
        description={t("queue.emptyDescription")}
        action={
          <>
            <Link href="/matches" className={buttonVariants({ variant: "secondary" })}>
              {t("queue.faceitHistory")}
            </Link>
            <Link href="/upload" className={buttonVariants({ variant: "primary" })}>
              <Upload className="h-4 w-4" aria-hidden />
              {t("queue.upload")}
            </Link>
          </>
        }
      />
    );
  }

  const counts = {
    active: items.filter((i) => ACTIVE.includes(i.stage)).length,
    done: items.filter((i) => i.stage === "done").length,
    failed: items.filter((i) => i.stage === "failed").length,
  };

  // Several demos dropped at once (e.g. a rival's before a match): when can they all be read?
  const waits = items.filter((i) => ACTIVE.includes(i.stage)).map((i) => i.readyInS);
  const known = waits.filter((w) => w !== null);
  const readyLine =
    waits.length < 2 || known.length === 0
      ? null
      : known.length < waits.length
        ? t("queue.someReadyIn", { n: known.length, all: waits.length })
        : t(counts.failed > 0 ? "queue.restReadyIn" : "queue.allReadyIn");
  const inTime = (s: number) => {
    const step = s <= 60 ? 5 : 10;
    const text =
      s <= 120
        ? t("queue.seconds", { n: Math.max(step, Math.ceil(s / step) * step) })
        : t("queue.minutes", { n: Math.round(s / 60) });
    return text.split(/(\d+)/).map((part, i) =>
      i % 2 === 1 ? (
        <span key={i} className="font-mono tabular-nums">
          {part}
        </span>
      ) : (
        part
      )
    );
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 sm:max-w-md">
        {[
          { label: t("queue.countActive"), value: counts.active, color: "var(--accent)" },
          { label: t("queue.countDone"), value: counts.done, color: "var(--good)" },
          { label: t("queue.countFailed"), value: counts.failed, color: "var(--mistake)" },
        ].map((c) => (
          <div
            key={c.label}
            className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2"
          >
            <p className="label-overline truncate text-[var(--text-tertiary)]">{c.label}</p>
            <p className="font-mono text-lg font-semibold tabular-nums" style={{ color: c.color }}>
              {c.value}
            </p>
          </div>
        ))}
      </div>
      {error && (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-[var(--mistake)]">
          <AlertCircle className="h-4 w-4 flex-shrink-0" aria-hidden /> {error}
        </p>
      )}
      {readyLine && (
        <p className="text-base text-[var(--text-primary)]" role="status">
          {readyLine} {inTime(Math.max(...known))}
        </p>
      )}
      <Card className="divide-y divide-[var(--border)] overflow-hidden p-0 md:p-0">
        {inReadingOrder(items).map((it) => {
          const active = ACTIVE.includes(it.stage);
          // The title is the map or the file; this tells two on one map apart.
          const detail = it.matchDate ? formatShortDate(it.matchDate) : it.map ? it.label : null;
          return (
            <div key={it.id} className="relative flex items-start gap-3 px-3 py-2.5 sm:items-center sm:px-4">
              <span aria-hidden className="absolute inset-y-0 left-0 w-[3px]" style={{ background: STAGE_COLOR[it.stage] }} />
              {it.map ? (
                <MapThumb map={it.map} size="sm" />
              ) : (
                <div
                  aria-hidden
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-3)] text-[var(--text-tertiary)]"
                >
                  <FileText className="h-4 w-4" />
                </div>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="min-w-0 truncate font-display font-semibold text-[var(--text-primary)]">
                      {it.map ? mapDisplayName(it.map) : it.label}
                    </p>
                    <SourceBadge source={it.source} />
                    <Badge variant={STAGE_BADGE[it.stage]}>
                      <StageIcon stage={it.stage} />
                      {t(`queue.stage.${it.stage}`)}
                      {it.stage === "parsing" && <span className="font-mono tabular-nums">{it.progress}%</span>}
                    </Badge>
                  </div>
                  {it.failure && (
                    <p className="mt-0.5 text-sm text-[var(--mistake)]">{t(`queue.failure.${it.failure}`)}</p>
                  )}
                  {(active || detail || !it.failure) && (
                    <p className="mt-0.5 truncate text-sm text-[var(--text-secondary)]">
                      {detail && (
                        <span className="text-[var(--text-tertiary)]">
                          {detail}
                          {!it.failure && (active ? it.readyInS !== null || !!it.ahead : !it.matchDate) && (
                            <span aria-hidden> · </span>
                          )}
                        </span>
                      )}
                      {active && it.readyInS !== null ? (
                        <>
                          {t("queue.readyIn")} <span className="text-[var(--text-primary)]">{inTime(it.readyInS)}</span>
                        </>
                      ) : active && it.ahead ? (
                        t("queue.ahead", { n: it.ahead })
                      ) : (
                        !it.failure &&
                        !it.matchDate && (
                          <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">
                            {formatDateTime(it.createdAt)}
                          </span>
                        )
                      )}
                    </p>
                  )}
                </div>
                {it.stage === "parsing" && (
                  // The badge says the same in words.
                  <div aria-hidden className="sm:w-48">
                    <Progress value={it.progress} />
                  </div>
                )}
                {it.stage === "failed" && it.needsNewFile && (
                  <Link href={it.uploadHref} className={buttonVariants({ variant: "secondary", size: "sm", className: "self-start sm:self-auto" })}>
                    <Upload className="h-3.5 w-3.5" aria-hidden />
                    {t("queue.upload")}
                  </Link>
                )}
                {it.stage === "failed" && !it.needsNewFile && (
                  <Button
                    size="sm"
                    variant="secondary"
                    className="self-start sm:self-auto"
                    disabled={busyId === it.id}
                    onClick={() => act(it.id, "POST", `/api/uploads/${it.id}/retry`)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                    {t("queue.retry")}
                  </Button>
                )}
              </div>
              {it.stage === "done" && it.matchId && (
                <Link href={`/matches/${it.matchId}`} className={buttonVariants({ variant: "primary", size: "sm" })}>
                  {t("queue.report")}
                </Link>
              )}
              {(it.stage === "failed" || it.stage === "queued") && (
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={busyId === it.id}
                  onClick={() => act(it.id, "DELETE", `/api/uploads/${it.id}`)}
                  aria-label={t(it.stage === "queued" ? "queue.cancel" : "queue.remove")}
                  title={t(it.stage === "queued" ? "queue.cancel" : "queue.remove")}
                >
                  <X className="h-4 w-4" aria-hidden />
                </Button>
              )}
            </div>
          );
        })}
      </Card>
    </div>
  );
}
