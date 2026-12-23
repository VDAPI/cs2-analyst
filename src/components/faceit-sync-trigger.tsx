"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import type { SyncResult } from "@/lib/faceit/sync";

interface FaceitSyncTriggerProps {
  hasFaceit: boolean;
}

export function FaceitSyncTrigger({ hasFaceit }: FaceitSyncTriggerProps) {
  const router = useRouter();
  const t = useT();
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const runSync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    setMessage(null);
    try {
      const res = await fetch("/api/faceit/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const data = (await res.json().catch(() => null)) as Partial<SyncResult> | null;
      if (!res.ok || !data) {
        const limited = res.status === 429 || data?.error === "rate_limited";
        setMessage({ ok: false, text: t(limited ? "faceitSync.rateLimited" : "faceitSync.unavailable") });
        return;
      }
      const { synced = 0, failed = 0 } = data;
      const text = [
        (synced > 0 || failed === 0) && (synced > 0 ? t("faceitSync.added", { n: synced }) : t("faceitSync.none")),
        failed > 0 && t("faceitSync.failed", { n: failed }),
      ].filter(Boolean);
      setMessage({ ok: failed === 0, text: text.join(" ") });
      router.refresh();
    } catch {
      setMessage({ ok: false, text: t("faceitSync.offline") });
    } finally {
      setSyncing(false);
    }
  }, [syncing, router, t]);

  if (!hasFaceit) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {syncing ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg bg-[var(--faceit-muted)] px-3 py-2 text-xs text-[var(--faceit)]"
        >
          <RefreshCw className="h-3 w-3 animate-spin" aria-hidden />
          {t("faceitSync.syncing")}
        </div>
      ) : message ? (
        <div
          role={message.ok ? "status" : "alert"}
          className={cn(
            "flex items-center gap-2 rounded-lg px-3 py-2 text-xs",
            message.ok
              ? "bg-[var(--good-muted)] text-[var(--good)]"
              : "bg-[var(--mistake-muted)] text-[var(--mistake)]"
          )}
        >
          {!message.ok && <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          {message.text}
        </div>
      ) : null}

      <Button
        variant="secondary"
        size="sm"
        onClick={runSync}
        disabled={syncing}
        className="border-[var(--faceit)] text-[var(--faceit)] hover:border-[var(--faceit)] hover:bg-[var(--faceit-muted)] hover:text-[var(--faceit)]"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} aria-hidden />
        {t("faceitSync.button")}
      </Button>
    </div>
  );
}
