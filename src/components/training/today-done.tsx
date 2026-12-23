"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Undo2 } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

/** Ticks a day of the weekly plan off, or back on. */
export function TodayDone({
  planId,
  day,
  done,
  onChange,
}: {
  planId: string;
  day: number;
  done: boolean;
  onChange: (done: boolean) => void;
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [, startRefresh] = useTransition();

  async function toggle() {
    onChange(!done);
    setSaving(true);
    const res = await fetch("/api/coach/plan", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId, day, done: !done }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      onChange(done);
      toast({ title: t("common.error"), variant: "error" });
      return;
    }
    // The screen already shows it; this drops the router's cached copy, so Back doesn't bring the old state.
    startRefresh(() => router.refresh());
  }

  const Icon = done ? Undo2 : Check;
  return (
    <Button variant={done ? "secondary" : "cta"} onClick={toggle} disabled={saving} className="max-sm:flex-1 pointer-coarse:h-11">
      <Icon className="h-4 w-4" strokeWidth={done ? 2 : 3} aria-hidden />
      {t(done ? "trening.dzis.dayUndo" : "trening.dzis.dayDone")}
    </Button>
  );
}
