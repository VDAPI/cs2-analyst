"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, MoreHorizontal, RefreshCw, Trash2 } from "lucide-react";
import { Button, EmptyState, InfoPopover, Input, buttonVariants, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import type { PremierImportRow } from "@/lib/import/load";
import { isOpen } from "@/lib/import/status";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatDateTime } from "@/lib/utils/formatters";
import { FailureNote, LimitLeft, MatchInfo, StateLink, useRefreshWhile } from "./import-row";

const AUTH_CODE_HELP = "https://help.steampowered.com/en/wizard/HelpWithGameIssue/?appid=730&issueid=128";

/** API error code → message key (the routes answer with `code`). */
const ERROR_KEYS: Record<string, MessageKey> = {
  invalid_share_code: "premier.invalidShareCode",
  invalid_replay_url: "premier.invalidReplayUrl",
  replay_mismatch: "premier.replayMismatch",
  invalid_auth_code: "premier.invalidAuthCode",
  no_steam: "premier.historyNeedsSteam",
  no_api_key: "premier.errNoApiKey",
  invalid_auth: "premier.errInvalidAuth",
  rate_limited: "premier.errRateLimited",
  steam_error: "premier.errSteam",
  limit: "premier.limitReached",
};

async function send(url: string, method: string, body?: unknown) {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as { code?: string; added?: number };
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: { code: "offline" } as { code?: string; added?: number } };
  }
}

interface Props {
  rows: PremierImportRow[];
  steamLinked: boolean;
  /** The server has a Steam key, so a sync can run. */
  historyAvailable: boolean;
  /** The player saved their code. */
  historyOn: boolean;
  lastSync: string | null;
  remaining: number;
  limit: number;
}

export function PremierTab({ rows, steamLinked, historyAvailable, historyOn, lastSync, remaining, limit }: Props) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [shareCode, setShareCode] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [lastCode, setLastCode] = useState("");

  useRefreshWhile(rows.some((r) => r.state.kind === "running"));

  /** One request: shows its error, or the toast, and reloads the lists. */
  async function run(key: string, url: string, method: string, body: unknown, done: (added: number) => string) {
    setBusy(key);
    const { ok, data } = await send(url, method, body);
    setBusy(null);
    if (!ok) {
      toast({
        title: data.code === "offline" ? t("faceitSync.offline") : t(ERROR_KEYS[data.code ?? ""] ?? "common.error"),
        variant: "error",
      });
    } else {
      toast({ title: done(data.added ?? 0), variant: "success" });
    }
    router.refresh();
    return ok;
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (await run("add", "/api/steam/matches", "POST", { shareCode }, () => t("premier.added"))) setShareCode("");
  }

  async function enable(e: React.FormEvent) {
    e.preventDefault();
    const body = { authCode, shareCode: lastCode };
    if (await run("history", "/api/steam/history", "PUT", body, (n) => t("premier.syncDone", { n }))) {
      setAuthCode("");
      setLastCode("");
    }
  }

  const spin = (key: string) => busy === key && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;
  const edge = "border-b border-[var(--border)] px-3 py-3 sm:px-5";

  return (
    <div>
      <form onSubmit={add} className={cn("flex items-center gap-2", edge)}>
        <Input
          value={shareCode}
          onChange={(e) => setShareCode(e.target.value)}
          aria-label={t("premier.shareCode")}
          placeholder="CSGO-…"
          className="min-w-0 flex-1 font-mono"
          autoComplete="off"
          spellCheck={false}
          required
        />
        <InfoPopover label={t("premier.shareCode")}>{t("premier.addDescription")}</InfoPopover>
        <Button type="submit" variant="secondary" disabled={busy !== null || !shareCode.trim()}>
          {spin("add")}
          {t("addMatches.add")}
        </Button>
      </form>

      {historyOn ? (
        <div className={cn("flex items-center justify-between gap-3", edge)}>
          <p className="min-w-0 text-sm text-[var(--text-secondary)]">
            {t("premier.historyTitle")}
            {lastSync && <span className="ml-2 whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{formatDateTime(lastSync)}</span>}
          </p>
          <span className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => run("off", "/api/steam/history", "DELETE", undefined, () => t("premier.disabled"))}
            >
              {t("addMatches.turnOff")}
            </Button>
            {historyAvailable && (
              <Button
                variant="secondary"
                size="icon"
                disabled={busy !== null}
                aria-label={t("premier.sync")}
                title={t("premier.sync")}
                onClick={() => run("sync", "/api/steam/sync", "POST", undefined, (n) => t("premier.syncDone", { n }))}
              >
                <RefreshCw className={cn("h-4 w-4", busy === "sync" && "animate-spin")} aria-hidden />
              </Button>
            )}
          </span>
        </div>
      ) : (
        historyAvailable && (
          <details className="group border-b border-[var(--border)]">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 py-2 text-sm font-semibold text-[var(--accent-hover)] sm:px-5">
              {t("addMatches.autoHistory")}
            </summary>
            {steamLinked ? (
              <form onSubmit={enable} className="flex flex-col gap-2 px-3 pb-3 sm:flex-row sm:items-center sm:px-5">
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <Input
                    value={authCode}
                    onChange={(e) => setAuthCode(e.target.value)}
                    aria-label={t("premier.authCode")}
                    placeholder={t("premier.authCode")}
                    className="min-w-0 flex-1 font-mono"
                    autoComplete="off"
                    spellCheck={false}
                    required
                  />
                  <InfoPopover label={t("premier.authCode")}>
                    <a
                      href={AUTH_CODE_HELP}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--accent-hover)] hover:underline"
                    >
                      {t("premier.authCodeHelp")} <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  </InfoPopover>
                </span>
                <Input
                  value={lastCode}
                  onChange={(e) => setLastCode(e.target.value)}
                  aria-label={t("premier.lastShareCode")}
                  placeholder={t("addMatches.lastCode")}
                  className="min-w-0 flex-1 font-mono"
                  autoComplete="off"
                  spellCheck={false}
                  required
                />
                <Button type="submit" variant="secondary" disabled={busy !== null}>
                  {spin("history")}
                  {t("premier.enable")}
                </Button>
              </form>
            ) : (
              <p className="px-3 pb-3 text-sm text-[var(--text-secondary)] sm:px-5">
                <Link href="/settings" className="font-semibold text-[var(--accent-hover)] hover:underline">
                  {t("premier.historyNeedsSteam")}
                </Link>
              </p>
            )}
          </details>
        )
      )}

      {rows.length === 0 ? (
        <EmptyState className="border-0 bg-transparent" title={t("premier.listEmpty")} />
      ) : (
        <ul className="divide-y divide-[var(--divider)]">
          {rows.map((row) => (
            <PremierRow key={row.id} row={row} busy={busy} run={run} />
          ))}
        </ul>
      )}
      <div className="flex border-t border-[var(--border)] bg-[var(--surface-2)] px-3 py-3 empty:hidden sm:px-5">
        <LimitLeft remaining={remaining} limit={limit} />
      </div>
    </div>
  );
}

function PremierRow({
  row,
  busy,
  run,
}: {
  row: PremierImportRow;
  busy: string | null;
  run: (key: string, url: string, method: string, body: unknown, done: (added: number) => string) => Promise<boolean>;
}) {
  const t = useT();
  const [more, setMore] = useState(false);
  const [replayUrl, setReplayUrl] = useState("");
  const open = isOpen(row.state);
  // Valve no longer has the demo: downloading again can't work, a file can.
  const gone = row.state.kind === "failed" && row.state.reason === "gone";
  const shortCode = row.shareCode.replace(/^CSGO-/, "").replace(/^(.{5}).*(.{5})$/, "$1…$2");

  return (
    <li className="px-3 py-2 sm:px-5">
      <div className="flex min-h-12 items-center gap-3">
        {row.match ? (
          <MatchInfo {...row.match} />
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-3">
            <span
              aria-hidden
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[var(--border)] bg-[var(--surface-3)] text-sm text-[var(--text-tertiary)]"
            >
              ?
            </span>
            <span className="min-w-0">
              <span className="block truncate font-mono text-sm text-[var(--text-primary)]" title={row.shareCode}>
                {shortCode}
              </span>
              <span className="block text-xs text-[var(--text-tertiary)]">
                <span className="font-mono tabular-nums">{formatDate(row.addedAt)}</span>
              </span>
            </span>
          </span>
        )}
        <StateLink state={row.state} />
        {open &&
          (row.hasReplayUrl && !gone ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy !== null}
              onClick={() => run(row.id, `/api/steam/matches/${row.id}/analyze`, "POST", {}, () => t("premier.queued"))}
            >
              {busy === row.id && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
              {t(row.state.kind === "failed" ? "addMatches.retry" : "premier.analyze")}
            </Button>
          ) : (
            <Link href={`/upload?tab=file&steam=${row.id}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              {t("addMatches.addFile")}
            </Link>
          ))}
        <Button
          variant="ghost"
          size="icon"
          aria-expanded={more}
          aria-label={t("addMatches.moreFor", { code: shortCode })}
          onClick={() => setMore(!more)}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <FailureNote state={row.state} className="pb-1" />
      {more && (
        <div className="flex flex-wrap items-center justify-end gap-2 pb-2 pt-1">
          {open && (
            <form
              className="flex min-w-0 flex-1 items-center gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const body = { shareCode: row.shareCode, replayUrl };
                if (await run(`url-${row.id}`, "/api/steam/matches", "POST", body, () => t("addMatches.linkSaved"))) {
                  setMore(false);
                  setReplayUrl("");
                }
              }}
            >
              <Input
                type="url"
                value={replayUrl}
                onChange={(e) => setReplayUrl(e.target.value)}
                aria-label={t("addMatches.valveLink")}
                placeholder={t("addMatches.valveLink")}
                className="min-w-0 flex-1 font-mono"
                autoComplete="off"
                required
              />
              <InfoPopover label={t("addMatches.valveLink")} className="max-sm:hidden">{t("premier.replayUrlHint")}</InfoPopover>
              <Button type="submit" variant="secondary" size="sm" disabled={busy !== null}>
                {t("common.save")}
              </Button>
            </form>
          )}
          <Button
            variant="danger"
            size="sm"
            disabled={busy !== null}
            onClick={() => {
              if (window.confirm(t("premier.removeConfirm")))
                void run(row.id, `/api/steam/matches/${row.id}`, "DELETE", undefined, () => t("addMatches.removed"));
            }}
          >
            <Trash2 className="h-4 w-4 sm:hidden" aria-hidden />
            <span className="max-sm:sr-only">{t("common.remove")}</span>
          </Button>
        </div>
      )}
    </li>
  );
}
