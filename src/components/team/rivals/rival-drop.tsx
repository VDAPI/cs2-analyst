"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, Loader2, Upload } from "lucide-react";
import { UpgradeHint } from "@/components/billing/upgrade-hint";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { RivalDemosState } from "@/lib/team/rival-demos";
import { DEMO_ACCEPT, demoPacking, unpackedName } from "@/lib/uploads/packing";
import { cn } from "@/lib/utils/cn";
import { RivalQueue } from "./rival-queue";
import { sendDemos, setPicker, useRivalUploads } from "./rival-uploads";

/** Same bound as POST /api/uploads. */
const MAX_FILE_BYTES = 700 * 1024 * 1024;

/**
 * "Drop the rival's demos": several demos at once (packed ones too), anywhere on the page.
 * Without `rivalId` every drop starts a new rival, whose players come out of
 * the demos; with it (a rival's own page) the files join that rival.
 */
export function RivalDrop({
  teamId,
  rivalId,
  queue = [],
  left = null,
  big = false,
  full = null,
  otherWays,
}: {
  teamId: string;
  rivalId?: string;
  /** Rivals whose demos are on their way, from the server. */
  queue?: RivalDemosState[];
  /** Demos left this month; null = no limit (nothing to show). */
  left?: number | null;
  /** Nothing else on the screen yet: a tall drop zone. */
  big?: boolean;
  /** The free team has all its rivals: one line about the plan instead of the drop zone. */
  full?: string | null;
  /** Adding a rival without files, folded under one button. */
  otherWays?: React.ReactNode;
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const zone = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Bumped to read a watched queue again after demos were linked without an upload. */
  const [round, setRound] = useState(0);
  const [otherOpen, setOtherOpen] = useState(false);
  const [notice, setNotice] = useState<{ text: string; plans?: boolean } | null>(null);
  // Rivals watched here, newest first. They stay after their last demo until closed.
  const [watched, setWatched] = useState<Array<{ id: string; initial?: RivalDemosState }>>(
    rivalId ? [{ id: rivalId, initial: queue[0] }] : queue.map((q) => ({ id: q.rivalId, initial: q }))
  );
  const sending = useRivalUploads();
  /** Files went in here, even if the server's queue doesn't say so yet. */
  const [started, setStarted] = useState(false);
  const filled = started || (rivalId ? sending.some((it) => it.rivalId === rivalId) || queue.some((q) => q.demos.length > 0) : watched.length > 0);
  const tall = big && !filled;

  const closed = useRef(new Set<string>());
  // Picked up later: files still being sent when the user comes back to this
  // page, and queues the server only now knows about (old folders moved here).
  const found = rivalId ? [] : [...new Set([...sending.filter((it) => it.teamId === teamId).map((it) => it.rivalId), ...queue.map((q) => q.rivalId)])];
  const foundKey = found.filter((id) => !watched.some((w) => w.id === id) && !closed.current.has(id)).join("~");
  useEffect(() => {
    if (foundKey) setWatched((w) => [...foundKey.split("~").filter((id) => !w.some((x) => x.id === id)).map((id) => ({ id })), ...w]);
  }, [foundKey]);

  /** The rival the open file dialog is for; the list can ask for one of its rows. */
  const target = useRef<string | undefined>(rivalId);
  const openFor = useCallback((id?: string) => {
    target.current = id;
    input.current?.click();
  }, []);
  useEffect(() => {
    if (rivalId) return;
    setPicker(openFor);
    return () => setPicker(null);
  }, [rivalId, openFor]);

  const start = useCallback(
    async (all: File[], into = rivalId) => {
      const files = all.filter((f) => demoPacking(f.name) != null && f.size <= MAX_FILE_BYTES);
      setNotice(files.length < all.length ? { text: t("teamRivals.onlyDem") } : null);
      if (files.length === 0) return;
      setBusy(true);
      const post = (path: string, body: unknown) =>
        fetch(`/api/teams/${teamId}/rivals${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      try {
        let id = into;
        if (!id) {
          const res = await post("", { files: files.map((f) => unpackedName(f.name).slice(0, 255)) });
          if (res.status === 409) return setNotice({ text: t("rivals.limit") });
          if (!res.ok) throw new Error(String(res.status));
          id = ((await res.json()) as { id: string }).id;
        }
        // Demos the user already has are linked, not sent again.
        const res = await post(`/${id}/demos`, { files: files.map((f) => ({ name: unpackedName(f.name).slice(0, 255), size: f.size })) });
        if (!res.ok) throw new Error(String(res.status));
        const { linked, room } = (await res.json()) as { linked: number[]; room: number };
        const fresh = files.filter((_, i) => !linked.includes(i));
        if (room < fresh.length) {
          setNotice({ text: linked.length + room === 0 ? t("teamRivals.noRoom") : t("teamRivals.addedSome", { n: linked.length + room, all: files.length }), plans: true });
          if (linked.length + room === 0 && !into) {
            await fetch(`/api/teams/${teamId}/rivals/${id}`, { method: "DELETE" });
            return;
          }
        }
        sendDemos(teamId, id, fresh.slice(0, room));
        if (linked.length + room > 0) setStarted(true);
        const watch = id;
        // Asked for from a row further down: the queue it goes to is up here.
        if (into !== rivalId) zone.current?.scrollIntoView({ block: "start" });
        closed.current.delete(watch);
        // A new key reads the queue again when the rival was already watched.
        if (!rivalId || linked.length > 0) setWatched((w) => [{ id: watch }, ...w.filter((x) => x.id !== watch)]);
        setRound((n) => (linked.length > 0 ? n + 1 : n));
      } catch {
        toast({ title: t("common.error"), variant: "error" });
      } finally {
        setBusy(false);
      }
    },
    [teamId, rivalId, t, toast]
  );

  // The whole page takes the files: a drop that misses the zone would open the demo in the browser.
  useEffect(() => {
    if (full) return;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setOver(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setOver(false);
      void start(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragover", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [start, full]);

  const onMoved = useCallback(
    (from: string, state: RivalDemosState) => {
      // Gone, but still in the queue this page was rendered with.
      closed.current.add(from);
      toast({ title: t("teamRivals.merged", { name: state.name }), variant: "success" });
      if (rivalId) router.replace(`/team/${teamId}/rivals/${state.rivalId}`);
      else setWatched((w) => [{ id: state.rivalId, initial: state }, ...w.filter((x) => x.id !== state.rivalId && x.id !== from)]);
    },
    [rivalId, router, t, teamId, toast]
  );
  const onClosed = useCallback((id: string) => {
    closed.current.add(id);
    setWatched((w) => w.filter((x) => x.id !== id));
  }, []);

  // Said before the drop; choosing files still works, demos already uploaded only get linked.
  const warning = notice ?? (left === 0 && !full ? { text: t("teamRivals.leftNone"), plans: true } : null);

  return (
    <>
      <section ref={zone} aria-label={t("teamRivals.drop")} className="scroll-mt-16 border-b border-[var(--border)] p-3 sm:px-5 sm:py-4">
        {full && <UpgradeHint text={full} action={t("teamRivals.plan")} />}
        <div
          hidden={full != null}
          className={cn(
            "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-dashed px-4 py-3 transition-colors",
            over ? "border-[var(--accent)] bg-[var(--accent-muted)]" : "border-[var(--border-hover)]",
            tall && "flex-col justify-center py-12 text-center sm:py-16"
          )}
        >
          <Upload className={cn("h-5 w-5 shrink-0 text-[var(--accent)] max-sm:hidden", tall && "h-8 w-8 max-sm:block")} aria-hidden />
          <div className={cn("min-w-0 flex-1 basis-40", tall && "flex-none basis-auto")}>
            <h2 className={cn("font-display text-base font-semibold", tall && "text-xl")}>
              {over ? t("teamRivals.dropHere") : t(rivalId && !tall ? "teamRivals.dropMore" : "teamRivals.drop")}
            </h2>
            <p className="text-[13px] text-[var(--text-secondary)]">
              <span className={cn(left !== null && !tall && "max-sm:hidden")}>{t(tall ? "teamRivals.dropBest" : "teamRivals.dropHint")}</span>
              {left !== null && left > 0 && (
                <>
                  <span aria-hidden className={cn(tall ? "hidden" : "max-sm:hidden")}>
                    {" · "}
                  </span>
                  <span className={cn("tabular-nums", tall && "block")}>{t("teamRivals.left", { n: left })}</span>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
            <Button variant={tall || (!rivalId && watched.length === 0) ? "cta" : "secondary"} disabled={busy} onClick={() => openFor(rivalId)} className="max-sm:flex-1">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {t("teamRivals.pick")}
            </Button>
            {otherWays && (
              <Button variant="ghost" aria-expanded={otherOpen} onClick={() => setOtherOpen((o) => !o)} className="px-3 text-[var(--text-secondary)]">
                {t("teamRivals.otherWays")}
                <ChevronDown className={cn("h-4 w-4 transition-transform", otherOpen && "rotate-180")} aria-hidden />
              </Button>
            )}
          </div>
          <input
            ref={input}
            type="file"
            accept={DEMO_ACCEPT}
            multiple
            hidden
            aria-label={t("teamRivals.pick")}
            onChange={(e) => {
              void start(Array.from(e.target.files ?? []), target.current);
              e.target.value = "";
            }}
          />
        </div>
        {warning && (
          <p role="status" className="mt-2 text-[13px] text-[var(--warning)]">
            {warning.text}{" "}
            {warning.plans && (
              <Link href="/pricing" className="text-[var(--accent-hover)] underline underline-offset-2">
                {t("teamRivals.plans")}
              </Link>
            )}
          </p>
        )}
        {otherOpen && otherWays && <div className="mt-4">{otherWays}</div>}
      </section>

      {watched.length > 0 && (
        <div className="border-b border-[var(--border)] empty:hidden">
          {watched.map((w, i) => (
            <RivalQueue
              key={`${w.id}:${w.initial ? "s" : round}`}
              teamId={teamId}
              rivalId={w.id}
              initial={w.initial}
              header={!rivalId}
              main={i === Math.max(0, watched.findIndex((x) => x.initial?.ready))}
              onMoved={(state) => onMoved(w.id, state)}
              onClosed={() => onClosed(w.id)}
            />
          ))}
        </div>
      )}
    </>
  );
}
