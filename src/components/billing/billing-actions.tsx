"use client";

import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Button, InfoPopover } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { useStripe } from "./use-stripe";

/** "Manage subscription" (Stripe portal) and "Refresh status" (sync from Stripe) on /billing. */
export function BillingActions({ portal }: { portal: boolean }) {
  const t = useT();
  const { busy, openPortal, sync } = useStripe();

  return (
    <div className="flex flex-wrap items-center gap-2 *:whitespace-nowrap">
      {portal && (
        <>
          <Button type="button" variant="secondary" size="sm" disabled={busy != null} onClick={() => void openPortal()}>
            {busy === "portal" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <ExternalLink className="h-4 w-4" aria-hidden />
            )}
            {t("billing.manage")}
          </Button>
          <InfoPopover label={t("billing.manageInfo")}>{t("billing.manageHint")}</InfoPopover>
        </>
      )}
      <Button type="button" variant="secondary" size="sm" disabled={busy != null} onClick={() => void sync()}>
        <RefreshCw className={busy === "sync" ? "h-4 w-4 animate-spin" : "h-4 w-4"} aria-hidden />
        {t(busy === "sync" ? "billing.refreshing" : "billing.refresh")}
      </Button>
    </div>
  );
}
