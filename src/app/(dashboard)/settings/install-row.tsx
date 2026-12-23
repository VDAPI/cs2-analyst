"use client";

import { useState } from "react";
import { Smartphone } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import { usePwa } from "@/components/pwa/pwa-provider";
import { useT } from "@/lib/i18n/client";
import { SettingsRow, StatusDot } from "./settings-row";

/** Install as an app (PWA, S18). Without a browser prompt the button shows how to do it by hand. */
export function InstallRow() {
  const t = useT();
  const toast = useToast();
  const { canInstall, installed, isIos, promptInstall } = usePwa();
  const [showSteps, setShowSteps] = useState(false);

  async function install() {
    if (!canInstall) return setShowSteps(!showSteps);
    if (await promptInstall()) toast({ title: t("pwa.installedToast"), variant: "success" });
  }

  return (
    <SettingsRow
      icon={<Smartphone className="h-[18px] w-[18px]" />}
      title={t("pwa.title")}
      status={installed && <StatusDot tone="on">{t("settings.appInstalled")}</StatusDot>}
      note={showSteps && !installed && <p role="status">{t(isIos ? "pwa.iosSteps" : "pwa.otherBrowsers")}</p>}
      action={
        !installed && (
          <Button variant="secondary" size="sm" onClick={install} aria-expanded={canInstall ? undefined : showSteps}>
            {t(canInstall ? "settings.install" : "settings.installHow")}
          </Button>
        )
      }
    />
  );
}
