"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, RefreshCw } from "lucide-react";
import { Button, Checkbox, InfoPopover, Input, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { DiscordIcon } from "./brand-icons";
import { useKeptState } from "./kept-state";
import { DialogActions, SettingsDialog } from "./settings-dialog";
import { SettingsRow, StatusDot } from "./settings-row";

export interface DiscordSettings {
  /** Discord display name of the linked account, null when not linked. */
  username: string | null;
  notify: boolean;
  /** Masked webhook (no token), null when none. */
  webhook: string | null;
  /** DISCORD_BOT_TOKEN is set on the server. */
  botConfigured: boolean;
}

/**
 * Settings → Discord (S26), one row: link the bot with a one-time code; inside,
 * notifications and the channel webhook. The test button is on the section.
 */
export function DiscordCard({ settings }: { settings: DiscordSettings }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { username, webhook, botConfigured } = settings;
  const [code, setCode] = useKeptState<string | null>("discord.code", null);
  const [notify, setNotify] = useKeptState("discord.notify", settings.notify);
  const [webhookInput, setWebhookInput] = useKeptState("discord.webhook", "");
  const [webhookError, setWebhookError] = useKeptState<string | null>("discord.webhookError", null);
  const [unlinking, setUnlinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const linked = username !== null;
  const [checking, setChecking] = useState(false);
  const [checkPending, startCheck] = useTransition();
  // "Check the link" answers once the refreshed page is in.
  useEffect(() => {
    if (!checking || checkPending) return;
    setChecking(false);
    if (linked) setCode(null);
    else toast({ title: t("discordSettings.stillWaiting"), variant: "info" });
  }, [checking, checkPending, linked, setCode, t, toast]);

  async function request(url: string, init: RequestInit): Promise<Response | null> {
    setBusy(true);
    try {
      return await fetch(url, init);
    } catch {
      toast({ title: t("common.error"), variant: "error" });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function newCode() {
    const res = await request("/api/discord/link", { method: "POST" });
    if (!res) return;
    if (!res.ok) return toast({ title: t("common.error"), variant: "error" });
    const data = (await res.json()) as { code: string };
    setCode(data.code);
  }

  async function copyCommand() {
    if (!code) return;
    const command = t("discordSettings.command", { code });
    try {
      await navigator.clipboard.writeText(command);
      toast({ title: t("discordSettings.copied"), variant: "success" });
    } catch {
      toast({ title: command, variant: "info" });
    }
  }

  async function unlink() {
    const res = await request("/api/discord/link", { method: "DELETE" });
    if (!res) return;
    if (!res.ok) {
      toast({ title: t("common.error"), variant: "error" });
      return;
    }
    setCode(null);
    setUnlinking(false);
    toast({ title: t("discordSettings.unlinked"), variant: "success" });
    router.refresh();
  }

  async function saveSettings(body: { notify?: boolean; webhookUrl?: string | null }): Promise<boolean> {
    const res = await request("/api/discord/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res) return false;
    if (res.status === 400) {
      setWebhookError(t("discordSettings.webhookInvalid"));
      return false;
    }
    if (!res.ok) {
      toast({ title: t("common.error"), variant: "error" });
      return false;
    }
    const data = (await res.json()) as { notify: boolean };
    setNotify(data.notify);
    setWebhookError(null);
    router.refresh();
    return true;
  }

  return (
    <>
      <SettingsRow
        id="discord"
        icon={<DiscordIcon />}
        tone="accent"
        title="Discord"
        info={
          <>
            {t("discordSettings.commands")}
            <br />
            {t("discordSettings.dmHint")}
          </>
        }
        status={
          <StatusDot tone={(linked && notify) || webhook ? "on" : "off"}>
            {username ?? t(webhook ? "settings.discordChannelOnly" : "common.notConnected")}
          </StatusDot>
        }
        action={
          linked ? (
            <Button variant="ghost" size="sm" onClick={() => setUnlinking(true)}>
              {t("common.disconnect")}
            </Button>
          ) : (
            !code &&
            botConfigured && (
              <Button variant="secondary" size="sm" onClick={newCode} disabled={busy}>
                {t("common.connect")}
              </Button>
            )
          )
        }
        openWhen={code !== null && !linked}
        panel={
          <div className="space-y-4">
            {!linked && code && (
              <div className="space-y-2">
                <p className="text-[13px] text-[var(--text-secondary)]">{t("discordSettings.codeHint")}</p>
                <p className="break-all font-mono text-lg text-[var(--text-primary)]">{t("discordSettings.command", { code })}</p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={copyCommand}>
                    <Copy className="h-3.5 w-3.5" aria-hidden /> {t("discordSettings.copy")}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setChecking(true);
                      startCheck(() => router.refresh());
                    }}
                    disabled={checkPending}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden /> {t("discordSettings.refresh")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={newCode} disabled={busy}>
                    {t("discordSettings.newCode")}
                  </Button>
                </div>
              </div>
            )}
            <Checkbox
              id="discord-notify"
              checked={linked && notify}
              disabled={busy || !linked}
              onChange={(e) => void saveSettings({ notify: e.target.checked })}
              label={
                <span>
                  <span className="block text-sm font-medium text-[var(--text-primary)]">{t("discordSettings.notify")}</span>
                  <span className="block text-[13px] text-[var(--text-secondary)]">
                    {t(botConfigured ? "discordSettings.notifyHint" : "discordSettings.botOff")}
                  </span>
                </span>
              }
            />
            <form
              className="space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await saveSettings({ webhookUrl: webhookInput })) {
                  setWebhookInput("");
                  toast({ title: t("discordSettings.webhookSaved"), variant: "success" });
                }
              }}
            >
              <div className="flex items-center gap-1.5 text-sm font-medium text-[var(--text-primary)]">
                {t("discordSettings.webhookTitle")}
                <InfoPopover label={t("discordSettings.webhookWhere")}>{t("discordSettings.webhookHint")}</InfoPopover>
              </div>
              {webhook && (
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 break-all font-mono text-xs text-[var(--text-secondary)]">
                    {t("discordSettings.webhookCurrent", { url: webhook })}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                    disabled={busy}
                    onClick={async () => {
                      if (await saveSettings({ webhookUrl: null })) toast({ title: t("discordSettings.webhookRemoved"), variant: "success" });
                    }}
                  >
                    {t("discordSettings.webhookRemove")}
                  </Button>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Input
                  value={webhookInput}
                  onChange={(e) => {
                    setWebhookInput(e.target.value);
                    setWebhookError(null);
                  }}
                  placeholder={t("discordSettings.webhookPlaceholder")}
                  aria-label={t("discordSettings.webhookTitle")}
                  aria-invalid={webhookError ? true : undefined}
                  inputMode="url"
                  autoComplete="off"
                  className="h-11 min-w-0 grow basis-44 py-0 md:h-9 md:text-[13px]"
                />
                <Button type="submit" variant="secondary" size="sm" className="max-md:grow md:h-9" disabled={busy || webhookInput.trim() === ""}>
                  {t("common.save")}
                </Button>
              </div>
              {webhookError && (
                <p role="alert" className="text-xs text-[var(--mistake)]">
                  {webhookError}
                </p>
              )}
            </form>
          </div>
        }
      />
      <SettingsDialog
        open={unlinking}
        onClose={() => !busy && setUnlinking(false)}
        title={t("settings.unlinkDiscordTitle")}
        body={t("settings.unlinkDiscordBody")}
      >
        <DialogActions>
          <Button variant="secondary" size="sm" onClick={() => setUnlinking(false)} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="danger" size="sm" onClick={unlink} disabled={busy}>
            {t(busy ? "common.disconnecting" : "common.disconnect")}
          </Button>
        </DialogActions>
      </SettingsDialog>
    </>
  );
}
