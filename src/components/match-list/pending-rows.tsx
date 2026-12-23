"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CircleAlert, Clock, Download, FileText, RotateCcw, X } from "lucide-react";
import { Badge, Button, Progress, buttonVariants, useToast } from "@/components/ui";
import { SourceBadge } from "@/components/match";
import { Panel } from "@/components/studio";
import { useLocale, useT } from "@/lib/i18n/client";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import type { QueueItem } from "@/lib/library";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { rowDate, rowDateTime, waitParts } from "./format";
import { ROW } from "./row-grid";

const POLL_MS = 3000;
/** How long a removed upload can be taken back. */
const UNDO_MS = 5000;
/** More failures than this fold behind "show all". */
const SHOWN_FAILURES = 3;

/** `done`: finished on the server, shown until the refreshed page brings its match row. */
type Stage = QueueItem["stage"] | "done";

const STAGE: Record<Stage, { label: MessageKey; icon: typeof Clock }> = {
  queued: { label: "matchList.stageQueued", icon: Clock },
  downloading: { label: "matchList.stageDownloading", icon: Download },
  parsing: { label: "matchList.stageParsing", icon: FileText },
  failed: { label: "matchList.failed", icon: CircleAlert },
  done: { label: "matchList.stageDone", icon: Check },
};

const isActive = (i: QueueItem) => i.stage !== "failed";

/** "ok. 30 s", the number in the numbers' font. */
function waitText(seconds: number, t: TFunction) {
  const { unit, n } = waitParts(seconds);
  return t(`queue.${unit}`, { n })
    .split(/(\d+)/)
    .map((part, i) =>
      i % 2 === 1 ? (
        <span key={i} className="font-mono tabular-nums">
          {part}
        </span>
      ) : (
        part
      )
    );
}

/** Uploads on their way to the matches below: waiting, downloading, analysing, failed. */
export function PendingPanel({ initialItems }: { initialItems: QueueItem[] }) {
  const router = useRouter();
  const t = useT();
  const toast = useToast();
  const [items, setItems] = useState(initialItems);
  const [fromServer, setFromServer] = useState(initialItems);
  const [done, setDone] = useState<Set<string>>(new Set());
  // A team demo has no row in the list below: it stays here with a link.
  const [teamDone, setTeamDone] = useState<QueueItem[]>([]);
  const [showAll, setShowAll] = useState(false);
  // Removed rows: "undo" while the request waits, then hidden for good.
  const [removed, setRemoved] = useState<Map<string, "undo" | "gone">>(new Map());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const itemsRef = useRef(items);

  // The page was rendered again (router.refresh): its list is newer than the polled one.
  if (fromServer !== initialItems) {
    setFromServer(initialItems);
    setItems(initialItems);
    setDone(new Set());
  }
  const removedRef = useRef(removed);
  useEffect(() => {
    itemsRef.current = items;
    removedRef.current = removed;
  }, [items, removed]);

  const mark = (id: string, state: "undo" | "gone" | null) =>
    setRemoved((old) => {
      const next = new Map(old);
      if (state) next.set(id, state);
      else next.delete(id);
      return next;
    });
  const remove = (id: string) => {
    mark(id, "undo");
    // Moving to another screen doesn't stop it; closing the tab sends it below.
    timers.current.set(
      id,
      setTimeout(async () => {
        timers.current.delete(id);
        const ok = await sendRemoval(id);
        mark(id, ok ? "gone" : null);
        if (!ok) toast({ title: t("matchList.failed"), variant: "error" });
        router.refresh();
      }, UNDO_MS)
    );
  };
  const undo = (id: string) => {
    // Too late once the request is out.
    if (!timers.current.has(id)) return;
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    mark(id, null);
  };
  useEffect(() => {
    const waiting = timers.current;
    const flush = () => {
      for (const [id, timer] of waiting) {
        clearTimeout(timer);
        void sendRemoval(id);
      }
      waiting.clear();
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, []);

  const active = items.some((i) => isActive(i) && !done.has(i.id));
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const poll = async () => {
      try {
        const res = await fetch("/api/uploads", { cache: "no-store" });
        if (res.ok && !stopped) {
          const next = ((await res.json()) as { items: QueueItem[] }).items;
          if (stopped) return;
          const ids = new Set(next.map((i) => i.id));
          const gone = itemsRef.current.filter((i) => isActive(i) && !ids.has(i.id) && !removedRef.current.has(i.id));
          setItems([...gone, ...next]);
          if (gone.length > 0) {
            // No longer unfinished: the page's own list has it as a match now.
            setDone(new Set(gone.map((i) => i.id)));
            setTeamDone((old) => [...old, ...gone.filter((i) => i.kind === "TEAM")]);
            router.refresh();
          }
        }
      } catch {
        // offline: the next round tries again
      }
      schedule();
    };
    const schedule = () => {
      clearTimeout(timer);
      if (!stopped && !document.hidden) timer = setTimeout(poll, POLL_MS);
    };
    const onVisibility = () => {
      clearTimeout(timer);
      if (!document.hidden) void poll();
    };

    schedule();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active, router]);

  const known = new Set(items.map((i) => i.id));
  const rows = [...teamDone.filter((i) => !known.has(i.id)), ...items].filter((i) => removed.get(i.id) !== "gone");
  if (rows.length === 0) return null;

  const isDone = (i: QueueItem) => done.has(i.id) || !known.has(i.id);
  const failed = rows.filter((i) => i.stage === "failed");
  // Old failures never push a demo in progress off the screen.
  const folded = !showAll && failed.length > SHOWN_FAILURES ? new Set(failed.slice(SHOWN_FAILURES).map((i) => i.id)) : null;
  const running = rows.filter((i) => isActive(i) && !isDone(i) && !removed.has(i.id));
  const waits = running.map((i) => i.readyInS);
  const times = waits.filter((w) => w !== null);
  // Several demos at once (a rival's before a match): when can they all be read?
  const ready = running.length > 1 && times.length > 0 && (
    <span className="ml-auto font-sans text-[13px] font-normal text-[var(--text-secondary)]">
      {t(times.length < waits.length ? "queue.someReadyIn" : "queue.allReadyIn")}{" "}
      <b className="font-semibold text-[var(--text-primary)]">{waitText(Math.max(...times), t)}</b>
    </span>
  );

  return (
    <Panel
      id="mecze.wtoku"
      title={t("matchList.pendingTitle")}
      actions={ready || undefined}
      summary={
        <>
          {failed.length > 0 && (
            <span className="text-[var(--mistake)]">
              {failed.length} <span className="font-sans font-normal">{t("matchList.failedShort")}</span>
            </span>
          )}
          {running.length > 0 && (
            <span>
              {running.length} <span className="font-sans font-normal text-[var(--text-secondary)]">{t("matchList.running")}</span>
            </span>
          )}
          {times.length > 0 && <span className="font-sans font-normal">{waitText(Math.max(...times), t)}</span>}
        </>
      }
    >
      <ul>
        {rows
          .filter((i) => !folded?.has(i.id))
          .map((item) =>
            removed.has(item.id) ? (
              <li
                key={item.id}
                data-testid="removed-row"
                className={cn(ROW, "grid-cols-[minmax(0,1fr)_auto] text-[13px] text-[var(--text-tertiary)]")}
              >
                <span role="status" className="truncate">
                  {t("matchList.removed")}
                </span>
                <Button size="sm" variant="ghost" className="h-11" onClick={() => undo(item.id)}>
                  {t("matchList.undo")}
                </Button>
              </li>
            ) : (
              <PendingRow key={item.id} item={item} stage={isDone(item) ? "done" : item.stage} onRemove={() => remove(item.id)} />
            )
          )}
        {folded && (
          <li className="border-t border-[var(--divider)]">
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="min-h-11 w-full text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              {t("matchList.showAllFailed", { n: failed.length })}
            </button>
          </li>
        )}
      </ul>
    </Panel>
  );
}

const sendRemoval = (id: string) =>
  fetch(`/api/uploads/${id}`, { method: "DELETE", keepalive: true }).then(
    (r) => r.ok || r.status === 404,
    () => false
  );

function PendingRow({ item, stage, onRemove }: { item: QueueItem; stage: Stage; onRemove: () => void }) {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = sending || refreshing;

  const retry = async () => {
    setSending(true);
    const status = await fetch(`/api/uploads/${item.id}/retry`, { method: "POST" }).then((r) => r.status, () => 0);
    setSending(false);
    if (status < 200 || status >= 300) {
      const key = status === 403 ? "matchList.limitReached" : status === 429 ? "matchList.tooFast" : "matchList.failed";
      toast({ title: t(key), variant: "error" });
    }
    startRefresh(() => router.refresh());
  };

  const name = item.map
    ? mapDisplayName(item.map)
    : item.source === "FACEIT"
      ? t("matchList.faceitMatch")
      : item.source === "STEAM"
        ? t("matchList.premierMatch")
        : item.fileName;
  const failed = stage === "failed";
  const running = stage === "parsing" || stage === "downloading" || stage === "done";
  const percent = stage === "done" ? 100 : stage === "parsing" ? item.progress : null;
  const Icon = STAGE[stage].icon;
  const waiting = stage === "queued" || stage === "parsing";
  const status = failed ? (
    t(`queue.failure.${item.failure ?? "server"}`)
  ) : (
    <>
      {t(STAGE[stage].label)}
      {waiting && item.readyInS !== null && <> · {waitText(item.readyInS, t)}</>}
      {stage === "queued" && item.readyInS === null && !!item.ahead && ` · ${t("queue.ahead", { n: item.ahead })}`}
    </>
  );

  return (
    <li
      data-testid="pending-row"
      data-stage={stage}
      className={cn(
        ROW,
        "md:grid-cols-[40px_minmax(0,1fr)_minmax(0,1.4fr)_176px]",
        failed || stage === "done" ? "max-md:grid-cols-[40px_minmax(0,1fr)_auto]" : "max-md:grid-cols-[40px_minmax(0,1fr)_44px]",
        running && "bg-[linear-gradient(90deg,var(--accent-muted),transparent_70%)]",
        failed && "bg-[linear-gradient(90deg,var(--mistake-muted),transparent_70%)]"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex h-10 w-10 items-center justify-center rounded-lg border bg-[var(--surface-3)]",
          failed
            ? "border-[var(--mistake)] text-[var(--mistake)]"
            : running
              ? "border-[var(--border-active)] text-[var(--accent-hover)]"
              : "border-[var(--border)] text-[var(--text-secondary)]"
        )}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>

      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate font-display text-[15px] font-semibold text-[var(--text-primary)]" title={name}>
            {name}
          </p>
          {/* "Mecz FACEIT" / "Mecz Premier" already says where it came from. */}
          {item.map && <SourceBadge source={item.source} />}
          {item.kind === "TEAM" && (
            <Badge variant="neutral" className="shrink-0 px-1.5 text-xs leading-none">
              {t("matchList.teamDemo")}
            </Badge>
          )}
        </div>
        <p className="truncate text-xs text-[var(--text-tertiary)] max-md:hidden">
          <span className="font-mono tabular-nums">{rowDateTime(item.createdAt, locale)}</span>
          {item.matchDate && ` · ${t("matchList.playedOn", { date: rowDate(item.matchDate, locale) })}`}
        </p>
        <p
          className={cn(
            "text-xs md:hidden",
            failed ? "text-[var(--mistake)]" : running ? "text-[var(--accent-hover)]" : "text-[var(--text-tertiary)]"
          )}
        >
          {status}
          {percent !== null && <> · <span className="font-mono tabular-nums">{percent}%</span></>}
        </p>
      </div>

      {running ? (
        <div className="flex items-center gap-3 text-xs max-md:absolute max-md:inset-x-0 max-md:bottom-0">
          <span className="shrink-0 whitespace-nowrap text-[var(--accent-hover)] max-md:hidden">{status}</span>
          <Bar value={percent} label={t(STAGE[stage].label)} />
          <span className="w-10 shrink-0 text-right font-mono font-semibold tabular-nums text-[var(--text-primary)] max-md:hidden">
            {percent !== null && `${percent}%`}
          </span>
        </div>
      ) : (
        <p
          className={cn("line-clamp-2 text-[13px] max-md:hidden", failed ? "text-[var(--mistake)]" : "text-[var(--text-secondary)]")}
        >
          {status}
        </p>
      )}

      <div className="flex min-w-11 items-center justify-end">
        {stage === "done" && item.kind === "TEAM" && (
          <Link href="/team-analysis" className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "h-9 text-[13px]")}>
            {t("matchList.open")}
          </Link>
        )}
        {failed && item.retryable && (
          <Button
            size="sm"
            variant="secondary"
            className="h-9 text-[13px]"
            disabled={busy}
            onClick={retry}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            {t("matchList.retry")}
          </Button>
        )}
        {failed && !item.retryable && (
          <Link href={item.uploadHref} className={cn(buttonVariants({ size: "sm", variant: "secondary" }), "h-9 text-[13px]")}>
            {t("matchList.uploadAgain")}
          </Link>
        )}
        {(failed || stage === "queued") && (
          <Button
            size="icon"
            variant="ghost"
            className="h-11 w-11"
            disabled={busy}
            aria-label={t(failed ? "matchList.remove" : "matchList.cancel", { match: name })}
            title={t(failed ? "matchList.remove" : "matchList.cancel", { match: name })}
            onClick={onRemove}
          >
            <X className="h-[18px] w-[18px]" aria-hidden />
          </Button>
        )}
      </div>
    </li>
  );
}

/** Progress without its text label (the row already says what is going on). */
function Bar({ value, label }: { value: number | null; label: string }) {
  return (
    <div role="group" aria-label={label} className="min-w-0 flex-1">
      <Progress value={value} className="max-md:[&>div]:h-[3px] max-md:[&>div]:rounded-none" />
    </div>
  );
}
