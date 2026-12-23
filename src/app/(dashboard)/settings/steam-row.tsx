"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { SteamIcon } from "./brand-icons";
import { SettingsRow, StatusDot } from "./settings-row";

export function SteamRow({ steamId, available }: { steamId: string | null; available: boolean }) {
  const t = useT();
  const toast = useToast();
  const [starting, setStarting] = useState(false);

  async function link() {
    setStarting(true);
    try {
      // Marks the next Steam sign-in as "link to this account", then the
      // regular NextAuth Steam sign-in (POST + CSRF) sends us to Steam.
      const res = await fetch("/api/auth/link-steam", { method: "POST" });
      if (!res.ok) throw new Error(String(res.status));
      await signIn("steam", { callbackUrl: "/settings?linked=steam" });
    } catch {
      setStarting(false);
      toast({ title: t("settings.linkStartFailed"), variant: "error" });
    }
  }

  return (
    <SettingsRow
      icon={<SteamIcon />}
      title="Steam"
      info={!steamId && available ? t("settings.steamHint") : undefined}
      status={
        <StatusDot tone={steamId ? "on" : "off"}>
          {t(steamId ? "common.connected" : available ? "common.notConnected" : "settings.unavailable")}
        </StatusDot>
      }
      action={
        steamId ? (
          <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]" title={steamId}>
            <span className="max-sm:hidden">{steamId}</span>
            <span className="sm:hidden">…{steamId.slice(-6)}</span>
          </span>
        ) : available ? (
          <Button variant="secondary" size="sm" onClick={link} disabled={starting}>
            {t("common.connect")}
          </Button>
        ) : undefined
      }
    />
  );
}
