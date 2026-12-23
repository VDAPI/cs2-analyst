"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

/** POSTs a new board and opens it; says why when it can't. */
export function useCreateBoard(teamId: string) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const create = useCallback(
    async (body: Record<string, unknown>, open = true): Promise<boolean> => {
      setBusy(true);
      const res = await fetch(`/api/teams/${teamId}/boards`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
      if (res?.ok) {
        const { id } = (await res.json()) as { id: string };
        if (open) router.push(`/team/${teamId}/boards/${id}`);
        else {
          router.refresh();
          setBusy(false);
        }
        return true;
      }
      setBusy(false);
      const limit = res?.status === 409 ? ((await res.json().catch(() => null)) as { max: number; upgrade: boolean } | null) : null;
      if (limit) toast({ title: t(limit.upgrade ? "teamTactics.limitFree" : "teamTactics.limit", { n: limit.max }), variant: "warning", duration: 8000 });
      else toast({ title: t(res?.status === 422 ? "teamTactics.noPositions" : "common.error"), variant: "error" });
      return false;
    },
    [router, t, teamId, toast]
  );
  return { create, busy };
}
