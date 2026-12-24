"use client";

import { useToast } from "@/components/ui";
import { shareOrCopy } from "@/components/share/share-button";
import { useT } from "@/lib/i18n/client";

/** Shares or copies the full address of a path, then says so (or shows it when copying failed). */
export function useCopyLink() {
  const t = useT();
  const toast = useToast();
  return async (path: string, title: string) => {
    const url = new URL(path, window.location.origin).toString();
    const ok = await shareOrCopy(url, title);
    if (ok === "sheet") return;
    toast(
      ok
        ? { title: t("share.copied"), variant: "success" }
        : { title: t("share.copyFailed", { url }), variant: "info", duration: 15000 }
    );
  };
}
