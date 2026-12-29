"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, CircleDashed, Loader2, Pencil, RotateCw, Trash2, X } from "lucide-react";
import { Button, Input, buttonVariants, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { waitParts } from "@/components/match-list/format";
import type { RivalDemo, RivalDemosState } from "@/lib/team/rival-demos";
import { TEAM_NAME_MAX } from "@/lib/team/roster";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { dropUploads, forget, moveUploads, resend, useRivalUploads, type SendItem } from "./rival-uploads";

const POLL_MS = 3000;
const JSON_HEADERS = { "Content-Type": "application/json" };
const iconButton = "grid h-8 w-8 shrink-0 place-items-center rounded-md text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11";

const inFlight = (d: RivalDemo) => d.stage !== "done" && d.stage !== "failed";
const isReady = (d: RivalDemo) => d.stage === "done" && !d.wrongTeam;
const progress = (s: RivalDemosState) => `${s.players.length > 0}|${s.demos.filter(isReady).length}`;

/**
 * One rival's demos from "sending" to "ready": files still in the browser on
 * top of what the server has. Asks the server every few seconds only while
 * something is on its way. The lineup, and which rival this really is, come
 * back with the same answer.
 */
export function RivalQueue({
  teamId,
  rivalId,
  initial,
  header = true,
  main = true,
  onMoved,
  onClosed,
}: {
  teamId: string;
  rivalId: string;
  initial?: RivalDemosState;
  /** Name, players and the way to the prep sheet; off on the rival's own page. */
  header?: boolean;
  /** The screen's one lime button is this rival's prep sheet. */
  main?: boolean;
  /** The demos belong to a rival the team already had. */
  onMoved: (state: RivalDemosState) => void;
  /** Closed by the user, or the rival is gone. */
  onClosed: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [state, setState] = useState<RivalDemosState | null>(initial ?? null);
  const [answering, setAnswering] = useState(false);
  const local = useRivalUploads().filter((it) => it.rivalId === rivalId);
  const url = `/api/teams/${teamId}/rivals/${rivalId}/demos`;

  // What the rest of the page is built from: a change here refreshes it.
  // The list doesn't know a rival just made here yet, the rival's own page already shows its demos.
  const seen = useRef<string | null>(initial ? progress(initial) : header ? "false|0" : null);
  const localRef = useRef(local);
  useEffect(() => {
    localRef.current = local;
  });

  // One request at a time: the first answer may move the demos and delete
  // this rival, and a second one on the way would then find nothing.
  const loading = useRef(false);
  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    const res = await fetch(url, { cache: "no-store" }).catch(() => null);
    loading.current = false;
    if (res?.status === 404) {
      onClosed();
      router.refresh();
      return;
    }
    if (!res?.ok) return;
    const next = (await res.json()) as RivalDemosState;
    forget(localRef.current.filter((it) => it.status === "sent" && (!it.uploadId || next.demos.some((d) => d.id === it.uploadId))).map((it) => it.key));
    if (seen.current !== null && seen.current !== progress(next)) router.refresh();
    seen.current = progress(next);
    if (next.rivalId !== rivalId) {
      moveUploads(rivalId, next.rivalId);
      onMoved(next);
      return;
    }
    setState(next);
  }, [url, rivalId, router, onMoved, onClosed]);

  useEffect(() => {
    if (!initial) void load();
    // Once: later answers come from polling.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const polling = local.some((it) => it.status === "sent") || (state?.demos.some(inFlight) ?? false);
  const sent = local.filter((it) => it.status === "sent").length;
  useEffect(() => {
    if (!polling) return;
    if (sent > 0) void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [polling, sent, load]);

  if (!state) return null;
  // A stored file stays here as "queued" until the server's answer has it.
  const waiting = local.filter((it) => !state.demos.some((d) => d.id === it.uploadId));
  const total = state.demos.length + waiting.length;
  const done = state.demos.filter(isReady).length;
  // All of it worked: the header says so, the rows have nothing left to tell.
  // Said once for all of them, when every file is in: one still being sent has no place in the queue yet.
  const waits = waiting.length > 0 ? [] : state.demos.filter(inFlight).flatMap((d) => (d.readyInS == null ? [] : [d.readyInS]));
  const wait = waits.length > 0 ? waitParts(Math.max(...waits)) : null;
  const settled = header && state.ready && done === total;
  if (!header && total === 0) return null;

  async function answer(option: RivalDemosState["ask"][number]) {
    setAnswering(true);
    const res = await fetch(url, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ matchId: option.matchId, side: option.side }) }).catch(() => null);
    if (res?.ok) {
      const { id } = (await res.json()) as { id: string };
      if (id !== rivalId) {
        const moved = await fetch(`/api/teams/${teamId}/rivals/${id}/demos`, { cache: "no-store" }).catch(() => null);
        moveUploads(rivalId, id);
        if (moved?.ok) onMoved((await moved.json()) as RivalDemosState);
        else onClosed();
        router.refresh();
      } else await load();
    } else toast({ title: t("common.error"), variant: "error" });
    setAnswering(false);
  }

  async function retry(d: RivalDemo) {
    const res = await fetch(`/api/uploads/${d.id}/retry`, { method: "POST" }).catch(() => null);
    if (res?.ok) void load();
    else toast({ title: res?.status === 403 ? t("teamRivals.noRoom") : res?.status === 409 ? t("teamRivals.retryGone") : t("common.error"), variant: "error" });
  }

  async function unlink(d: RivalDemo) {
    const res = await fetch(`${url}?upload=${encodeURIComponent(d.id)}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) void load();
    else toast({ title: t("common.error"), variant: "error" });
  }

  async function remove() {
    if (total > 0 && !window.confirm(t("rivals.deleteConfirm"))) return;
    dropUploads(rivalId);
    await fetch(`/api/teams/${teamId}/rivals/${rivalId}`, { method: "DELETE" }).catch(() => null);
    router.refresh();
    onClosed();
  }

  return (
    <section
      aria-label={state.name}
      // With several rivals at once each is a block of its own: a band with the name, its demos under it, a gap before the next one.
      className={cn(header ? "border-b border-[var(--border)] shadow-[inset_2px_0_0_var(--group)] not-last:mb-2 not-first:border-t" : "border-b border-[var(--border)] last:border-b-0")}
      style={{ "--group": state.ask.length > 0 ? "var(--warning)" : polling || waiting.length > 0 ? "var(--accent)" : state.ready ? "var(--good)" : "var(--border-hover)" } as React.CSSProperties}
    >
      {header && (
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-[var(--surface-2)] px-3 py-2.5 sm:px-5">
          <div className="min-w-0 flex-1 basis-40">
            <RivalName key={state.name} teamId={teamId} rivalId={rivalId} name={state.name} onSaved={(name) => setState({ ...state, name })} />
            {/* While we ask who it is, the question says it all. */}
            {(state.players.length > 0 || state.ask.length === 0) && (
              <p className="truncate text-[13px] text-[var(--text-secondary)]">{state.players.length > 0 ? state.players.join(", ") : t("teamRivals.finding")}</p>
            )}
          </div>
          <div className="order-3 flex items-center gap-4 max-sm:w-full max-sm:justify-between sm:order-2">
            <p className="text-sm text-[var(--text-secondary)]" aria-live="polite">
              <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                {done}/{total}
              </span>{" "}
              {t("teamRivals.done")}
              {wait && (
                <>
                  {" · "}
                  {t("teamRivals.restIn")} <span className="whitespace-nowrap font-semibold text-[var(--text-primary)]">{t(`queue.${wait.unit}`, { n: wait.n })}</span>
                </>
              )}
            </p>
            {state.ready && (
              <Link href={`/team/${teamId}/rivals/${rivalId}`} className={buttonVariants({ variant: main ? "cta" : "secondary", size: "md", className: "px-4" })}>
                {t("teamRivals.open")}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
            )}
          </div>
          {/* Nobody in it yet: the bin deletes the rival. A known one is only put away, it stays in the list. */}
          {state.players.length === 0 ? (
            <button type="button" onClick={() => void remove()} aria-label={t("teamRivals.cancel")} title={t("teamRivals.cancel")} className={cn(iconButton, "order-2 -mr-2 hover:text-[var(--mistake)] sm:order-3")}>
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          ) : (
            waiting.length === 0 &&
            !state.demos.some(inFlight) && (
              <button type="button" onClick={onClosed} aria-label={t("teamRivals.close")} title={t("teamRivals.close")} className={cn(iconButton, "order-2 -mr-2 sm:order-3")}>
                <X className="h-4 w-4" aria-hidden />
              </button>
            )
          )}
        </header>
      )}

      {state.ask.length > 0 && (
        <div className="px-3 py-3 sm:px-5" role="group" aria-label={t("teamRivals.who")}>
          <p className="mb-2 text-sm font-semibold text-[var(--warning)]">{t("teamRivals.who")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {state.ask.map((o) => (
              <button
                key={`${o.matchId}${o.side}`}
                type="button"
                disabled={answering}
                onClick={() => void answer(o)}
                className="flex min-h-14 min-w-0 items-center gap-3 rounded-lg border border-[var(--border-hover)] px-3 py-2 text-left transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-muted)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-50"
              >
                <span className="w-16 shrink-0">
                  <span className="block font-mono text-base font-semibold tabular-nums">
                    {o.score[0]}:{o.score[1]}
                  </span>
                  <span className="block truncate text-xs text-[var(--text-tertiary)]">{mapDisplayName(o.map)}</span>
                </span>
                <span className="min-w-0 flex-1 text-sm">
                  {o.knownAs && <span className="block truncate font-semibold">{o.knownAs}</span>}
                  <span className="line-clamp-2 text-[var(--text-secondary)]">{o.names.join(", ")}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <ul hidden={settled}>
        {state.demos.map((d) => (
          <DemoRow key={d.id} demo={d} onRetry={() => void retry(d)} onUnlink={() => void unlink(d)} />
        ))}
        {waiting.map((it) => (
          <SendRow key={it.key} item={it} />
        ))}
      </ul>
    </section>
  );
}

function RivalName({ teamId, rivalId, name, onSaved }: { teamId: string; rivalId: string; name: string; onSaved: (name: string) => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [draft, setDraft] = useState<string | null>(null);

  async function save() {
    const next = draft?.trim();
    if (!next || next === name) return setDraft(null);
    const res = await fetch(`/api/teams/${teamId}/rivals/${rivalId}`, { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ name: next }) }).catch(() => null);
    if (!res?.ok) return toast({ title: t("common.error"), variant: "error" });
    onSaved(next);
    router.refresh();
  }

  if (draft === null) {
    return (
      <h3 className="flex min-w-0 items-center gap-1 font-display text-base font-semibold">
        <span className="truncate">{name}</span>
        <button type="button" onClick={() => setDraft(name)} aria-label={t("teamRivals.rename")} className={iconButton}>
          <Pencil className="h-3.5 w-3.5" aria-hidden />
        </button>
      </h3>
    );
  }
  return (
    <form
      className="flex max-w-sm items-center gap-2 pb-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      onKeyDown={(e) => e.key === "Escape" && setDraft(null)}
    >
      <Input autoFocus value={draft} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} maxLength={TEAM_NAME_MAX} aria-label={t("teamRivals.name")} className="h-9 py-0 pointer-coarse:h-11" />
      <Button type="submit" variant="secondary" size="sm" className="h-9">
        {t("teamRivals.save")}
      </Button>
    </form>
  );
}

/** Icon, what it is, how far it got, one action. */
function Row({
  tone,
  title,
  status,
  pct,
  children,
}: {
  tone: "done" | "busy" | "wait" | "error" | "warn";
  title: React.ReactNode;
  status: React.ReactNode;
  /** Draws the bar. */
  pct?: number;
  children?: React.ReactNode;
}) {
  const icon = {
    done: <CheckCircle2 className="h-4 w-4 text-[var(--good)]" aria-hidden />,
    busy: <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)] motion-reduce:animate-none" aria-hidden />,
    wait: <CircleDashed className="h-4 w-4 text-[var(--text-tertiary)]" aria-hidden />,
    error: <AlertCircle className="h-4 w-4 text-[var(--mistake)]" aria-hidden />,
    warn: <AlertCircle className="h-4 w-4 text-[var(--warning)]" aria-hidden />,
  }[tone];
  return (
    <li className="relative flex min-h-11 items-center gap-3 border-t border-[var(--border)] px-3 py-1 text-sm sm:px-5">
      {icon}
      {/* A reason with a button next to it takes the whole line on a phone: the title goes above it. */}
      <span className={cn("flex min-w-0 flex-1 items-center gap-x-3", (tone === "error" || tone === "warn") && "max-sm:flex-col max-sm:items-stretch max-sm:py-1")}>
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {status && (
          <span
            className={cn(
              "shrink-0 text-[13px]",
              tone === "error" ? "text-[var(--mistake)] max-sm:shrink" : tone === "warn" ? "text-[var(--warning)]" : "text-[var(--text-secondary)]"
            )}
          >
            {status}
          </span>
        )}
      </span>
      {pct !== undefined && <span className="w-10 shrink-0 text-right font-mono text-[13px] tabular-nums">{pct}%</span>}
      {children}
      {pct !== undefined && (
        <span aria-hidden className="absolute inset-x-0 -bottom-px h-0.5">
          <span className="block h-full bg-[var(--accent)] transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </span>
      )}
    </li>
  );
}

function DemoRow({ demo: d, onRetry, onUnlink }: { demo: RivalDemo; onRetry: () => void; onUnlink: () => void }) {
  const t = useT();
  const title = d.map ? (
    <>
      <span className="font-semibold">{d.map}</span>
      {d.score && <span className="ml-2 font-mono font-semibold tabular-nums">{d.score.join(":")}</span>}
      <span className="ml-2 text-[var(--text-secondary)]">{d.opponent ? `${t("teamRivals.vs")} ${d.opponent}` : d.fileName}</span>
    </>
  ) : (
    <span className="text-[var(--text-secondary)]">{d.fileName}</span>
  );
  if (d.wrongTeam) {
    return (
      <Row tone="warn" title={title} status={t("teamRivals.wrongTeam")}>
        <Button variant="secondary" size="sm" onClick={onUnlink}>
          {t("teamRivals.unlink")}
        </Button>
      </Row>
    );
  }
  switch (d.stage) {
    case "done":
      return <Row tone="done" title={title} status={<span className="sr-only">{t("teamRivals.done")}</span>} />;
    case "failed":
      return (
        <Row tone="error" title={title} status={d.failure && d.failure !== "server" ? t(`queue.failure.${d.failure}`) : t("teamRivals.failed")}>
          {d.retryable && <RetryButton onClick={onRetry} />}
          <button type="button" onClick={onUnlink} className={cn(iconButton, "-mr-2")} aria-label={t("teamRivals.remove")}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        </Row>
      );
    case "parsing":
      return <Row tone="busy" title={title} status={t("teamRivals.parsing")} pct={d.progress} />;
    default:
      return <Row tone="wait" title={title} status={t(d.stage === "downloading" ? "teamRivals.downloading" : "teamRivals.queued")} />;
  }
}

function SendRow({ item }: { item: SendItem }) {
  const t = useT();
  const title = <span className="text-[var(--text-secondary)]">{item.file.name}</span>;
  if (item.status === "error") {
    const why = { failed: "teamRivals.sendFailed", notDemo: "teamRivals.notDemo", limit: "teamRivals.overLimit" } as const;
    return (
      <Row tone="error" title={title} status={t(why[item.error ?? "failed"])}>
        {item.error === "failed" && <RetryButton onClick={() => resend(item.key)} />}
        <button type="button" onClick={() => forget([item.key])} className={cn(iconButton, "-mr-2")} aria-label={t("teamRivals.remove")}>
          <X className="h-4 w-4" aria-hidden />
        </button>
      </Row>
    );
  }
  if (item.status === "waiting" || item.status === "sent") return <Row tone="wait" title={title} status={t(item.status === "sent" ? "teamRivals.queued" : "teamRivals.waiting")} />;
  return <Row tone="busy" title={title} status={t(item.pct >= 100 ? "teamRivals.saving" : "teamRivals.sending")} pct={item.pct} />;
}

function RetryButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <Button variant="secondary" size="sm" onClick={onClick}>
      <RotateCw className="h-3.5 w-3.5" aria-hidden />
      {t("teamRivals.retry")}
    </Button>
  );
}
