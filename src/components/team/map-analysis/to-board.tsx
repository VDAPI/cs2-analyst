"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LayoutDashboard } from "lucide-react";
import { useToast } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";
import type { Marks, PlayerMark } from "@/lib/team/map-view";
import { getMapConfig } from "@/lib/utils/maps";

/** "Na tablicę": a new tactic board with the positions, routes and grenades on the map. An icon: the rounds need the room next to the map. */
export function ToBoard({ teamId, map, name, side, marks, players, names }: { teamId: string; map: string; name: string; side: "CT" | "T"; marks: Marks; players: PlayerMark[]; names: string[] }) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const failed = (key: "teamMap.toBoardFull" | "teamMap.toBoardFailed") => {
    setBusy(false);
    toast({ title: t(key), variant: "error" });
  };

  const create = async () => {
    setBusy(true);
    try {
      // The board schema brings zod along: only for someone who clicks.
      const { boardFromRound, worldToBoard } = await import("@/lib/team/board");
      const config = getMapConfig(map) ?? null;
      const data = boardFromRound(
        config,
        side,
        players.map(([x, y, n]) => ({ name: names[n], x, y })),
        (marks.g ?? []).map((g) => ({ type: g.type, x: g.at[0], y: g.at[1] })),
        { setup: name, utility: "" }
      );
      const [setup, nades] = data.steps;
      setup.name = t("teamMap.boardSetup");
      nades.name = t("teamMap.boardNades");
      nades.items.push(
        ...(marks.w ?? [])
          .filter((w) => w.n > 0)
          .map((w, i) => ({
            id: `w${i + 1}`,
            kind: "arrow" as const,
            color: side === "CT" ? ("ct" as const) : ("t" as const),
            points: w.pts.map(([x, y]): [number, number] => {
              const p = worldToBoard(config, x, y);
              return [p.x, p.y];
            }),
          }))
      );
      const res = await fetch(`/api/teams/${teamId}/boards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.slice(0, 60), map, side, data }),
      });
      if (!res.ok) return failed(res.status === 409 ? "teamMap.toBoardFull" : "teamMap.toBoardFailed");
      const { id } = (await res.json()) as { id: string };
      router.push(`/team/${teamId}/boards/${id}`);
    } catch {
      failed("teamMap.toBoardFailed");
    }
  };

  const label = t(busy ? "teamMap.toBoardBusy" : "teamMap.toBoard");
  return (
    <button
      type="button"
      onClick={create}
      disabled={busy}
      aria-label={label}
      title={label}
      className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-md border border-[var(--border-hover)] text-[var(--text-primary)] hover:bg-[var(--surface-3)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11", busy && "animate-pulse opacity-60")}
    >
      <LayoutDashboard aria-hidden className="h-4 w-4" />
    </button>
  );
}
