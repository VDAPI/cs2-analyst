"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { FaceitIcon } from "./brand-icons";
import { DialogActions, SettingsDialog } from "./settings-dialog";
import { SettingsRow, StatusDot } from "./settings-row";

interface FaceitRowProps {
  /** Nickname (or id) of the linked account, null when not linked. */
  account: string | null;
  /** The server has a FACEIT OAuth client. */
  available: boolean;
  /**
   * Origin FACEIT returns to (FACEIT_OAUTH_BASE_URL). It may be another port
   * than this page (S20: :3443 vs :3000).
   */
  origin: string | null;
}

export function FaceitRow({ account, available, origin }: FaceitRowProps) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { update } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    async function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin && event.origin !== origin) return;
      if (event.data?.type !== "faceit-linked") return;
      await update();
      router.replace("/settings?linked=faceit");
      router.refresh();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [update, router, origin]);

  // Opened from another host (a phone at the computer's Wi-Fi IP while FACEIT
  // returns to localhost) the link can't finish here: say so up front.
  const [elsewhere, setElsewhere] = useState(false);
  useEffect(() => {
    setElsewhere(origin !== null && new URL(origin).hostname !== window.location.hostname);
  }, [origin]);

  function link() {
    const w = 500;
    const h = 700;
    const left = window.screenX + (window.outerWidth - w) / 2;
    const top = window.screenY + (window.outerHeight - h) / 2;
    const popup = window.open("/api/faceit/link", "faceit-link", `width=${w},height=${h},left=${left},top=${top},popup=yes`);
    if (!popup) {
      // Popup blocked: run the flow in this tab, it comes back to /settings.
      window.location.href = "/api/faceit/link";
      return;
    }
    // When the popup closes, re-read the account even if its message never
    // arrived (a browser that cut the opener link on the way through faceit.com).
    const timer = window.setInterval(() => {
      if (!popup.closed) return;
      window.clearInterval(timer);
      void update().then(() => router.refresh());
    }, 700);
  }

  async function unlink() {
    setBusy(true);
    try {
      const res = await fetch("/api/faceit/unlink", { method: "POST" });
      if (!res.ok) throw new Error(String(res.status));
      await update();
      setConfirming(false);
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SettingsRow
        icon={<FaceitIcon />}
        tone="faceit"
        title="FACEIT"
        info={!account && available ? t("settings.faceitHint") : undefined}
        status={
          <StatusDot tone={account ? "on" : "off"}>
            {account ?? t(available ? "common.notConnected" : "settings.unavailable")}
          </StatusDot>
        }
        note={!account && available && elsewhere && origin ? t("settings.faceitLocalOnly", { origin }) : undefined}
        action={
          account ? (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              {t("common.disconnect")}
            </Button>
          ) : available ? (
            <Button variant="cta" size="sm" onClick={link}>
              {t("common.connect")}
            </Button>
          ) : undefined
        }
      />
      <SettingsDialog
        open={confirming}
        onClose={() => !busy && setConfirming(false)}
        title={t("settings.unlinkFaceitTitle")}
        body={t("settings.unlinkFaceitBody")}
      >
        <DialogActions>
          <Button variant="secondary" size="sm" onClick={() => setConfirming(false)} disabled={busy}>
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
