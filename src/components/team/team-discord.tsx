"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Send } from "lucide-react";
import { Button, Input, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { RareSection } from "./rival/rare-section";

/**
 * Roster → Discord: the channel that gets one message per team match
 * (owner and coach). `minPlayers` is null while the roster is too small for any match to count.
 */
export function TeamDiscord({ teamId, connected, minPlayers }: { teamId: string; connected: boolean; minPlayers: number | null }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  async function save(webhook: string | null) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/teams/${teamId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ discordWebhookUrl: webhook }),
      });
      if (!res.ok) {
        setError(t(res.status === 400 ? "discordSettings.webhookInvalid" : "common.error"));
        return;
      }
      setUrl("");
      setEditing(false);
      toast({ title: t("common.saved"), variant: "success" });
      router.refresh();
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    try {
      const res = await fetch(`/api/teams/${teamId}/discord-test`, { method: "POST" });
      toast({
        title: t(
          res.ok
            ? "discordSettings.testSent"
            : res.status === 410
              ? "teamDiscord.gone"
              : res.status === 429
                ? "teamDiscord.wait"
                : "discordSettings.testFailed",
        ),
        variant: res.ok ? "success" : "error",
      });
      if (!res.ok) router.refresh(); // a deleted webhook was forgotten
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  const dot = (
    <span
      className={`block h-2 w-2 shrink-0 rounded-full ${!connected ? "bg-[var(--text-disabled)]" : minPlayers === null ? "bg-[var(--warning)]" : "bg-[var(--good)]"}`}
      aria-hidden
    />
  );

  return (
    <RareSection
      title="Discord"
      summary={
        <span className="flex items-center justify-end gap-2 font-sans font-normal">
          {dot}
          {t(connected ? "teamSquad.discordOn" : "teamSquad.discordOff")}
        </span>
      }
    >
      <div className="max-w-2xl space-y-3 px-3 py-4 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--text-primary)]">{t("teamDiscord.channel")}</p>
            <p className="flex items-start gap-1.5 text-sm text-[var(--text-tertiary)]">
              <span className="mt-1.5">{dot}</span>
              {!connected ? t("teamDiscord.off") : minPlayers === null ? t("teamDiscord.noRoster") : t("teamDiscord.on", { n: minPlayers })}
            </p>
          </div>
          {connected && !editing && (
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => void test()} disabled={busy}>
                <Send className="h-3.5 w-3.5" aria-hidden /> {t("teamDiscord.test")}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)} disabled={busy}>
                {t("teamDiscord.change")}
              </Button>
            </div>
          )}
        </div>
        {(!connected || editing) && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save(url.trim());
            }}
          >
            <div className="flex min-w-0 flex-wrap gap-2">
              <Input
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError("");
                }}
                placeholder={t("discordSettings.webhookPlaceholder")}
                aria-label={t("teamDiscord.address")}
                className="min-w-0 flex-1 font-mono text-xs"
                inputMode="url"
                autoComplete="off"
              />
              <Button type="submit" variant="primary" disabled={busy || !url.trim()}>
                {t("common.connect")}
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-sm text-[var(--mistake)]">
                {error}
              </p>
            )}
            <details className="group/hint text-xs text-[var(--text-tertiary)]">
              <summary className="flex min-h-11 cursor-pointer items-center gap-1 md:min-h-0">
                <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform group-open/hint:rotate-90" aria-hidden />
                {t("discordSettings.webhookWhere")}
              </summary>
              <p className="mt-1">{t("discordSettings.webhookHint")}</p>
            </details>
            {editing && (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setEditing(false);
                    setUrl("");
                    setError("");
                  }}
                  disabled={busy}
                >
                  {t("common.cancel")}
                </Button>
                <Button type="button" variant="danger" size="sm" onClick={() => void save(null)} disabled={busy}>
                  {t("common.disconnect")}
                </Button>
              </div>
            )}
          </form>
        )}
      </div>
    </RareSection>
  );
}
