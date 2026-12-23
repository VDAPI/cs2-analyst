"use client";

import { useState } from "react";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/translate";
import { useKeptState } from "./kept-state";
import { PublicProfileRow, type PublicProfileSettings } from "./public-profile-row";
import { SettingsPanel } from "./settings-panel";
import { SharesRow, type ShareRow } from "./shares-row";

const LINKS = { one: "settings.linksOne", few: "settings.linksFew", many: "settings.linksMany" } as const;

/** What other people can open: the public profile and shared links (S16). */
export function OthersPanel({ profile, shares, shareCount }: { profile: PublicProfileSettings; shares: ShareRow[]; shareCount: number }) {
  const t = useT();
  const locale = useLocale();
  const [profileOn] = useKeptState("profile.on", profile.enabled);
  // A suggested address has a random ending: keep the first one, not a new one after every refresh.
  const [slug] = useState(profile.slug);
  const links = t(LINKS[pluralForm(locale, shareCount)], { n: shareCount });

  return (
    <SettingsPanel
      id="settings.inni"
      title={t("settings.othersTitle")}
      summary={<span>{profileOn ? `${t("settings.profileShort")} · ${links}` : links}</span>}
      stripSummary={shareCount}
      anchors={["profil-publiczny"]}
    >
      <PublicProfileRow {...profile} slug={slug} />
      <SharesRow shares={shares} count={shareCount} />
    </SettingsPanel>
  );
}
