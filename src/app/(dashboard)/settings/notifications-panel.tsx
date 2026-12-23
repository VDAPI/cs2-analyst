"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell } from "lucide-react";
import { InfoPopover, useToast } from "@/components/ui";
import { usePwa } from "@/components/pwa/pwa-provider";
import { useT } from "@/lib/i18n/client";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/notifications/push-client";
import { DiscordCard, type DiscordSettings } from "./discord-card";
import { SettingsPanel } from "./settings-panel";
import { SettingsRow, StatusDot, Switch } from "./settings-row";

/** "Analysis ready" messages: push on this device (S18) and Discord (S26). */
export function NotificationsPanel({ discord }: { discord: DiscordSettings }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { isIos, installed } = usePwa();
  const [push, setPush] = useState<PushState | "loading">("loading");
  const [busy, setBusy] = useState(false);
  const discordOn = (discord.username !== null && discord.notify) || discord.webhook !== null;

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

  /** One test for every channel that is on. */
  async function sendTest() {
    setBusy(true);
    const send = (on: boolean, url: string) => (on ? fetch(url, { method: "POST" }).catch(() => null) : undefined);
    const [device, channel] = await Promise.all([
      send(push === "on", "/api/push/test"),
      send(discordOn, "/api/discord/test"),
    ]);
    const { dmError } = ((await channel?.json().catch(() => null)) ?? {}) as { dmError?: string | null };
    setBusy(false);
    if (channel) router.refresh(); // a deleted webhook is dropped by the test
    if (dmError === "cannot_dm") {
      return toast({ title: t("discordSettings.testCannotDm"), variant: "error", duration: 10000 });
    }
    const failed = [device, channel].some((res) => res !== undefined && !res?.ok);
    toast(
      failed
        ? { title: t("settings.testFailed"), variant: "error" }
        : { title: t("push.testSent"), variant: "success" }
    );
  }

  const blocked = push === "denied" || push === "unsupported";
  const on = (push === "on" ? 1 : 0) + (discordOn ? 1 : 0);
  return (
    <SettingsPanel
      id="settings.powiadomienia"
      title={t("settings.notifyTitle")}
      summary={push !== "loading" && <span>{t("settings.countOf", { n: on, total: 2 })}</span>}
      anchors={["discord"]}
      actions={
        <>
          <InfoPopover label={t("settings.infoAbout", { name: t("settings.notifyTitle") })}>{t("settings.notifyInfo")}</InfoPopover>
          {on > 0 && (
            <button
              type="button"
              onClick={sendTest}
              disabled={busy}
              className="ml-auto min-h-11 shrink-0 rounded-md text-[13px] font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)] focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none disabled:opacity-40"
            >
              {t("settings.notifyTest")}
            </button>
          )}
        </>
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
      <DiscordCard settings={discord} />
    </SettingsPanel>
  );
}
