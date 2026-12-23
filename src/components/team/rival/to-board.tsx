"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LayoutDashboard } from "lucide-react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { BoardData } from "@/lib/team/board";

/** "Na tablicę": a new tactic board that starts from the round of this cell, to draw our answer on. */
export function ToBoard({ teamId, rivalId, map, rivalSide, name, data }: { teamId: string; rivalId: string; map: string; rivalSide: "CT" | "T"; name: string; data: BoardData }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const res = await fetch(`/api/teams/${teamId}/boards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The board is ours: the side we answer from.
        body: JSON.stringify({ name: name.slice(0, 60), map, side: rivalSide === "CT" ? "T" : "CT", data, fromRival: { rivalId, side: rivalSide } }),
      });
      if (res.ok) {
        const { id } = (await res.json()) as { id: string };
        router.push(`/team/${teamId}/boards/${id}`);
        return;
      }
      toast({ title: res.status === 409 ? t("teamBoard.limit") : t("common.error"), variant: "error" });
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    }
    setBusy(false);
  }

  return (
    <button
      type="button"
      onClick={() => void create()}
      disabled={busy}
      aria-label={`${t("teamRival.toBoard")}: ${name}`}
      title={t("teamRival.toBoard")}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[var(--border)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-50 pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <LayoutDashboard className="h-4 w-4" aria-hidden />
    </button>
  );
}
