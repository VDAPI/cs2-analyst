"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";

/** `reason` of a refused seat change (409, PATCH …/members/[memberId]). */
const REASON: Record<string, MessageKey> = {
  no_plan: "teamSquad.seatNoPlan",
  payer: "teamSquad.seatPayer",
  full: "teamSquad.seatFull",
};

/** Changes under /api/teams/[teamId]: says what went wrong, refreshes the screen after success. */
export function useTeamCall(teamId: string) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  // Busy until the new data is on screen: the next change to the player list is built from it.
  const [refreshing, startRefresh] = useTransition();

  async function call(path: string, method: "PATCH" | "DELETE", body?: Record<string, unknown>, { refresh = true } = {}): Promise<boolean> {
    setSending(true);
    const res = await fetch(`/api/teams/${teamId}${path}`, {
      method,
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    }).catch(() => null);
    setSending(false);
    if (res?.ok) {
      if (refresh) startRefresh(() => router.refresh());
      return true;
    }
    const { reason } = ((await res?.json().catch(() => null)) ?? {}) as { reason?: string };
    toast({ title: t((reason && REASON[reason]) || (res?.status === 403 ? "team.forbidden" : "common.error")), variant: "error" });
    return false;
  }

  return { call, busy: sending || refreshing };
}
