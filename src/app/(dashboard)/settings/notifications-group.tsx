"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { useToast } from "@/components/ui";
import { usePwa } from "@/components/pwa/pwa-provider";
import { useT } from "@/lib/i18n/client";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/notifications/push-client";
import { DiscordIcon } from "./brand-icons";
import { DiscordCard, type DiscordSettings } from "./discord-card";
import { SettingsGroup, SettingsRow, StatusDot, Switch } from "./settings-row";

/** "Analysis ready" messages: push on this device (S18) and Discord (S26). */
export function NotificationsGroup({ discord }: { discord: DiscordSettings }) {
  const t = useT();
  const toast = useToast();
  const { isIos, installed } = usePwa();
  const [push, setPush] = useState<PushState | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const discordOn = discord.username !== null || discord.webhook !== null;

  useEffect(() => {
    getPushState()
      .then(setPush)
      .catch(() => setPush("unsupported"));
  }, []);

  async function toggle(on: boolean) {
    setBusy(true);
    try {
      setPush(on ? await enablePush() : await disablePush());
    } catch {
      toast({ title: t("push.failed"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    const urls = [push === "on" && "/api/push/test", discordOn && "/api/discord/test"].filter((u) => u !== false);
    const sent = await Promise.all(urls.map((url) => fetch(url, { method: "POST" }).then((r) => r.ok, () => false)));
    setBusy(false);
    toast(
      sent.every(Boolean)
        ? { title: t("push.testSent"), variant: "success" }
        : { title: t("settings.testFailed"), variant: "error" }
    );
  }

  const blocked = push === "denied" || push === "unsupported";
  return (
    <SettingsGroup
      title={t("settings.notifyTitle")}
      action={
        (push === "on" || discordOn) && (
          <button
            type="button"
            onClick={sendTest}
            disabled={busy}
            className="-my-3 min-h-11 shrink-0 text-[13px] font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] disabled:opacity-40"
          >
            {t("settings.notifyTest")}
          </button>
        )
      }
    >
      <SettingsRow
        icon={<Bell className="h-[18px] w-[18px]" />}
        tone="accent"
        title={t("settings.thisDevice")}
        status={blocked && <StatusDot>{t(push === "denied" ? "settings.pushBlocked" : "settings.pushUnsupported")}</StatusDot>}
        info={
          push === "denied"
            ? t("push.denied")
            : push === "unsupported"
              ? t(isIos && !installed ? "push.iosHint" : "push.unsupported")
              : undefined
        }
        action={
          !blocked && (
            <Switch checked={push === "on"} disabled={busy || push === "loading"} label={t("settings.thisDevice")} onChange={toggle} />
          )
        }
      />
      <SettingsRow
        icon={<DiscordIcon />}
        tone="accent"
        title="Discord"
        status={
          <StatusDot on={discordOn}>
            {t(discord.username ? "common.connected" : discord.webhook ? "settings.discordChannelOnly" : "common.notConnected")}
          </StatusDot>
        }
        // DiscordCard brings its own card frame; inside the row it would be a box in a box.
        panel={
          <div className="*:rounded-none *:border-0 *:bg-transparent *:p-0 *:shadow-none md:*:p-0">
            <DiscordCard settings={discord} />
          </div>
        }
      />
    </SettingsGroup>
  );
}
