"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { BillingInterval, PaidPlan } from "@/lib/billing/prices";

type Busy = PaidPlan | "portal" | "sync" | null;

/** The three Stripe actions of /pricing and /billing: checkout, customer portal, status sync. */
export function useStripe() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<Busy>(null);

  async function run(what: Busy, action: () => Promise<void>) {
    setBusy(what);
    try {
      await action();
    } catch {
      toast({ title: t("billing.error"), variant: "error" });
    } finally {
      setBusy(null);
    }
  }

  async function toPortal() {
    const res = await fetch("/api/billing/portal", { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as { url?: string };
    if (data.url) window.location.assign(data.url);
    else toast({ title: t("billing.error"), variant: "error" });
  }

  async function checkout(plan: PaidPlan, interval: BillingInterval) {
    const res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan, interval }),
    });
    const data = (await res.json().catch(() => ({}))) as { url?: string; code?: string };
    if (data.url) {
      toast({ title: t("billing.redirecting"), variant: "info" });
      window.location.assign(data.url);
    } else if (data.code === "has_subscription") {
      toast({ title: t("billing.alreadySubscribed"), variant: "info" });
      await toPortal();
    } else {
      toast({ title: t(data.code === "not_configured" ? "billing.notConfigured" : "billing.error"), variant: "error" });
    }
  }

  return {
    busy,
    /** A paying account changes its plan in the portal, never through a second checkout. */
    choose: (plan: PaidPlan, interval: BillingInterval, subscribed: boolean) =>
      run(plan, () => (subscribed ? toPortal() : checkout(plan, interval))),
    openPortal: () => run("portal", toPortal),
    sync: () =>
      run("sync", async () => {
        const res = await fetch("/api/billing/sync", { method: "POST" });
        toast({ title: t(res.ok ? "billing.refreshed" : "billing.error"), variant: res.ok ? "success" : "error" });
        if (res.ok) router.refresh();
      }),
  };
}
