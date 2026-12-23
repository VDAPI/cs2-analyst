"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Button, Checkbox, EmptyState, buttonVariants, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { SyncResult } from "@/lib/faceit/sync";
import { filterHistory, historyMaps, type ResultFilter } from "@/lib/faceit/filters";
import type { FaceitImportRow } from "@/lib/import/load";
import { isOpen } from "@/lib/import/status";
import { cn } from "@/lib/utils/cn";
import { formatDateTime } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { FailureNote, LimitLeft, MatchInfo, StateLink, useRefreshWhile } from "./import-row";

/** Rows shown before "show more". */
const PAGE = 20;

const chip =
  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none max-md:h-11";
const chipOff = "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]";
const chipOn = "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]";

interface Props {
  rows: FaceitImportRow[];
  nickname: string | null;
  linked: boolean;
  lastSync: string | null;
  /** The server fetches FACEIT demos itself (Downloads API). */
  downloads: boolean;
  remaining: number;
  limit: number;
  batchSize: number;
  /** Opened from a FACEIT room (browser extension). */
  selected: string | null;
}

export function FaceitTab({ rows, nickname, linked, lastSync, downloads, remaining, limit, batchSize, selected }: Props) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const cap = Math.min(remaining, batchSize);

  const [lineupOnly, setLineupOnly] = useState(false);
  const [result, setResult] = useState<ResultFilter>("all");
  const [map, setMap] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(downloads && cap > 0 ? rows.filter((r) => r.id === selected && isOpen(r.state)).map((r) => r.id) : [])
  );
  const [keepDemo, setKeepDemo] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState<"sync" | "analyze" | null>(null);

  useRefreshWhile(rows.some((r) => r.state.kind === "running"));

  const maps = useMemo(() => historyMaps(rows), [rows]);
  const lineups = rows.filter((r) => r.lineup !== null).length;
  const filtered = filterHistory(rows, { map, result, period: "all" }).filter((r) => !lineupOnly || r.lineup !== null);
  const selectedAt = filtered.findIndex((r) => r.id === selected);
  const visible = filtered.slice(0, Math.max(shown, selectedAt + 1));
  const toSend = visible.filter((r) => picked.has(r.id) && isOpen(r.state));
  const pickable = visible.filter((r) => isOpen(r.state));

  useEffect(() => {
    if (selected) document.getElementById(`faceit-match-${selected}`)?.scrollIntoView({ block: "center" });
  }, [selected]);

  const fail = (title: string) => toast({ title, variant: "error" });

  async function sync() {
    setBusy("sync");
    try {
      const res = await fetch("/api/faceit/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const data = (await res.json().catch(() => null)) as Partial<SyncResult> | null;
      if (!res.ok || !data) {
        const limited = res.status === 429 || data?.error === "rate_limited";
        fail(t(limited ? "faceitSync.rateLimited" : "faceitSync.unavailable"));
        return;
      }
      const { synced = 0, failed = 0 } = data;
      if (failed > 0) fail(t("faceitSync.failed", { n: failed }));
      else toast({ title: synced > 0 ? t("faceitSync.added", { n: synced }) : t("faceitSync.none"), variant: "success" });
      router.refresh();
    } catch {
      fail(t("faceitSync.offline"));
    } finally {
      setBusy(null);
    }
  }

  async function analyze() {
    setBusy("analyze");
    try {
      const res = await fetch("/api/faceit/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: toSend.map((r) => r.id), keepDemo }),
      });
      const data = (await res.json().catch(() => null)) as { mode?: string; uploadUrl?: string; queued?: unknown[] } | null;
      if (!res.ok || !data) {
        fail(t("addMatches.analyzeFailed"));
        return;
      }
      if (data.mode === "upload" && data.uploadUrl) {
        router.push(data.uploadUrl);
        return;
      }
      const queued = data.queued?.length ?? 0;
      if (queued < toSend.length) fail(t("addMatches.queuedSome", { n: queued, all: toSend.length }));
      else toast({ title: t("addMatches.queued", { n: queued }), variant: "success" });
      setPicked(new Set());
      router.refresh();
    } catch {
      fail(t("faceitSync.offline"));
    } finally {
      setBusy(null);
    }
  }

  /** A new filter starts a new selection, so nothing hidden is sent or counted. */
  const refilter = (apply: () => void) => {
    apply();
    setPicked(new Set());
  };

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  if (!linked) {
    return (
      <EmptyState
          className="border-0 bg-transparent"
        title={t("addMatches.linkFaceit")}
        action={
          <Link href="/settings" className={buttonVariants({ variant: "cta" })}>
            {t("faceitRoom.connect")}
          </Link>
        }
      />
    );
  }

  const syncButton = (
    <Button
      variant="secondary"
      size="icon"
      onClick={sync}
      disabled={busy !== null}
      aria-label={t(busy === "sync" ? "faceitSync.syncing" : "faceitSync.button")}
      title={t("faceitSync.button")}
    >
      <RefreshCw className={cn("h-4 w-4", busy === "sync" && "animate-spin")} aria-hidden />
    </Button>
  );

  return (
    <div>
      <div className="flex items-center justify-between gap-3 px-3 py-3 sm:px-5">
        <p className="min-w-0 truncate text-sm text-[var(--text-tertiary)]">
          <b className="font-semibold text-[var(--text-primary)]">{nickname ?? "FACEIT"}</b>
          {lastSync && <span className="ml-2 font-mono text-xs tabular-nums">{formatDateTime(lastSync)}</span>}
        </p>
        <span className="flex shrink-0 items-center gap-3">
          {downloads && pickable.length > 0 && cap > 0 && (
            <button
              type="button"
              onClick={() => setPicked(toSend.length > 0 ? new Set() : new Set(pickable.slice(0, cap).map((r) => r.id)))}
              className="min-h-11 text-sm font-semibold text-[var(--accent-hover)] hover:underline md:min-h-9"
            >
              {toSend.length > 0 ? t("addMatches.clear") : t("addMatches.pickNewest", { n: Math.min(cap, pickable.length) })}
            </button>
          )}
          {syncButton}
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          className="border-0 bg-transparent"
          title={t("addMatches.faceitEmpty")}
          action={
            <Button variant="cta" onClick={sync} disabled={busy !== null}>
              {busy === "sync" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {t("addMatches.fetchHistory")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 pb-3 sm:px-5">
            {lineups > 0 && (
              <button
                type="button"
                aria-pressed={lineupOnly}
                onClick={() => refilter(() => setLineupOnly(!lineupOnly))}
                className={cn(chip, lineupOnly ? chipOn : chipOff)}
              >
                {t("addMatches.lineupFilter")} <span className="font-mono tabular-nums">{lineups}</span>
              </button>
            )}
            <select
              aria-label={t("addMatches.result")}
              value={result}
              onChange={(e) => refilter(() => setResult(e.target.value as ResultFilter))}
              className={cn(chip, "bg-[var(--surface-1)]", result === "all" ? chipOff : chipOn)}
            >
              <option value="all">{t("addMatches.result")}</option>
              <option value="WIN">{t("addMatches.wins")}</option>
              <option value="LOSS">{t("addMatches.losses")}</option>
            </select>
            <select
              aria-label={t("addMatches.map")}
              value={map}
              onChange={(e) => refilter(() => setMap(e.target.value))}
              className={cn(chip, "bg-[var(--surface-1)]", map === "all" ? chipOff : chipOn)}
            >
              <option value="all">{t("addMatches.map")}</option>
              {maps.map((m) => (
                <option key={m} value={m}>
                  {mapDisplayName(m)}
                </option>
              ))}
            </select>
          </div>

          {visible.length === 0 && <EmptyState className="border-0 bg-transparent" title={t("addMatches.noMatch")} />}
          <ul className="divide-y divide-[var(--divider)]">
            {visible.map((row) => {
              const open = isOpen(row.state);
              const checked = picked.has(row.id) && open;
              const info = (
                <MatchInfo
                  map={row.map}
                  score={row.score}
                  won={row.result ? row.result === "WIN" : null}
                  date={row.date}
                  lineup={row.lineup}
                />
              );
              return (
                <li
                  key={row.id}
                  id={`faceit-match-${row.id}`}
                  className={cn(
                    "flex min-h-16 scroll-mt-24 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 sm:px-5",
                    checked && "bg-[var(--accent-muted)]",
                    row.id === selected && open && "shadow-[inset_3px_0_0_var(--accent)]"
                  )}
                >
                  {downloads ? (
                    open ? (
                      <Checkbox
                        checked={checked}
                        disabled={!checked && toSend.length >= cap}
                        onChange={() => toggle(row.id)}
                        className="flex min-w-0 flex-1 gap-3"
                        label={info}
                      />
                    ) : (
                      <span className="flex min-w-0 flex-1 pl-8">{info}</span>
                    )
                  ) : (
                    info
                  )}
                  <span className="flex shrink-0 items-center gap-2">
                    <StateLink state={row.state} />
                    {open && (
                      <a
                        href={row.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t("addMatches.openRoom", { map: mapDisplayName(row.map) })}
                        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), !downloads && "max-sm:hidden")}
                      >
                        {!downloads && t("addMatches.demo")}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                      </a>
                    )}
                    {open && !downloads && (
                      <Link
                        href={`/upload?tab=file&faceit=${row.id}`}
                        aria-label={t("addMatches.addFileFor", { map: mapDisplayName(row.map) })}
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                      >
                        {t("addMatches.addFile")}
                      </Link>
                    )}
                  </span>
                  <FailureNote state={row.state} className={downloads ? "pl-8" : undefined} />
                </li>
              );
            })}
          </ul>
          {visible.length < filtered.length && (
            <div className="border-t border-[var(--border)] p-3 text-center">
              <Button variant="ghost" onClick={() => setShown(visible.length + PAGE)}>
                {t("addMatches.more", { n: filtered.length - visible.length })}
              </Button>
            </div>
          )}

          {/* -24px: over the shell's bottom padding, right above the phone menu. */}
          <div className="sticky -bottom-6 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--border)] bg-[var(--surface-2)] px-3 py-3 sm:px-5">
            <LimitLeft remaining={remaining} limit={limit} />
            {downloads ? (
              <>
                <Button variant="ghost" size="sm" aria-expanded={more} onClick={() => setMore(!more)}>
                  {t("addMatches.moreOptions")}
                </Button>
                <Button variant="cta" className="ml-auto" onClick={analyze} disabled={busy !== null || toSend.length === 0}>
                  {busy === "analyze" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                  {t("addMatches.analyze")}
                  {toSend.length > 0 && <span className="font-mono tabular-nums">{toSend.length}</span>}
                </Button>
                {more && (
                  <Checkbox
                    checked={keepDemo}
                    onChange={(e) => setKeepDemo(e.target.checked)}
                    label={t("addMatches.keepDemo")}
                    className="w-full"
                  />
                )}
              </>
            ) : (
              <Link href="/upload?tab=file" className={cn(buttonVariants({ variant: "cta" }), "ml-auto")}>
                {t("addMatches.dropFiles")}
              </Link>
            )}
          </div>
        </>
      )}
    </div>
  );
}
