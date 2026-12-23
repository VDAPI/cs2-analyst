"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { Button, useToast, type ButtonProps } from "@/components/ui";
import type { MessageKey } from "@/lib/i18n/format";
import { useT } from "@/lib/i18n/client";

/** The API's own texts are for logs; these are for the admin. */
const WHY: Partial<Record<number, MessageKey>> = { 409: "admin.analyses.retryRunning", 410: "admin.analyses.noFile" };

/** Runs a failed or stuck analysis again, without the player's monthly limit. */
export function RetryButton({ id, icon, ...props }: { id: string; icon?: boolean } & Omit<ButtonProps, "id" | "onClick">) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function retry() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/uploads/${id}/retry`, { method: "POST" }).catch(() => null);
      if (!res?.ok) {
        const why = WHY[res?.status ?? 0];
        toast({ title: t("admin.analyses.retryFailed"), description: why && t(why), variant: "error" });
      } else {
        toast({ title: t("admin.analyses.retryOk"), variant: "success" });
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button {...props} onClick={retry} disabled={busy || props.disabled} aria-busy={busy}>
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : icon ? (
        <RotateCcw className="h-4 w-4" aria-hidden />
      ) : null}
      {t("admin.analyses.retry")}
    </Button>
  );
}

/** Reads the page's data again: "is Redis back?". */
export function CheckAgainButton(props: Omit<ButtonProps, "onClick">) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const asked = useRef(false);
  useEffect(() => {
    if (pending || !asked.current) return;
    // The fresh list still has this row, so nothing changed: say it.
    asked.current = false;
    toast({ title: t("admin.issues.stillDown"), variant: "warning" });
  }, [pending, toast, t]);
  return (
    <Button
      {...props}
      disabled={pending || props.disabled}
      aria-busy={pending}
      onClick={() =>
        startTransition(() => {
          asked.current = true;
          router.refresh();
        })
      }
    >
      {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {t("admin.issues.check")}
    </Button>
  );
}
