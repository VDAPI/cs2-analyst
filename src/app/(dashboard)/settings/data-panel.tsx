"use client";

import { usePwa } from "@/components/pwa/pwa-provider";
import { useT } from "@/lib/i18n/client";
import { InstallRow } from "./install-row";
import { SettingsPanel } from "./settings-panel";

/** The app itself and the player's data; the server passes the export row. */
export function DataPanel({ children }: { children: React.ReactNode }) {
  const t = useT();
  const { installed } = usePwa();
  return (
    <SettingsPanel
      id="settings.dane"
      title={t("settings.appTitle")}
      summary={<span>{t(installed ? "settings.appInstalled" : "settings.appInBrowser")}</span>}
    >
      <InstallRow />
      {children}
    </SettingsPanel>
  );
}
