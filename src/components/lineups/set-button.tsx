"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

/** Adds a lineup to the team's set, or takes it out (owner and coach). */
export function SetButton({ teamId, groupId, inSet, primary }: { teamId: string; groupId: string; inSet: boolean; primary: boolean }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  async function change() {
    setSaving(true);
    const url = `/api/teams/${teamId}/lineups`;
    const res = await (inSet
      ? fetch(`${url}/${groupId}`, { method: "DELETE" })
      : fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ groupId }) })
    ).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      toast({ title: t(res?.status === 409 ? "lineups.setFull" : "lineups.setFailed"), variant: "error" });
      return;
    }
    toast({ title: t(inSet ? "lineups.setRemoved" : "lineups.setAdded"), variant: "success" });
    startRefresh(() => router.refresh());
  }

  const Icon = inSet ? Trash2 : Plus;
  return (
    <Button type="button" variant={inSet ? "ghost" : primary ? "cta" : "secondary"} onClick={change} disabled={saving || refreshing} className={inSet ? "" : "grow"}>
      <Icon className="h-4 w-4" aria-hidden />
      {t(inSet ? "lineups.setRemove" : "lineups.setAdd")}
    </Button>
  );
}
