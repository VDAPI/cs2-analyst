"use client";

import { useT } from "@/lib/i18n/client";
import { InfoPopover } from "./info-popover";

/** The (i) beside a title, for a description that shouldn't take a line. Without `title` it is about the screen. */
export function TitleInfo({ title, children }: { title?: React.ReactNode; children: string }) {
  const t = useT();
  const label =
    title === undefined
      ? t("studio.aboutScreen")
      : typeof title === "string"
        ? `${t("nav.more")}: ${title}`
        : t("nav.more");
  return <InfoPopover label={label}>{children}</InfoPopover>;
}
