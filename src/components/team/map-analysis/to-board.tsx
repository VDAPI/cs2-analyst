"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { Marks, PlayerMark } from "@/lib/team/map-view";
import { getMapConfig } from "@/lib/utils/maps";

/** "Na tablicę": a new tactic board with the positions, routes and grenades on the map. */
export function ToBoard({ teamId, map, name, side, marks, players, names }: { teamId: string; map: string; name: string; side: "CT" | "T"; marks: Marks; players: PlayerMark[]; names: string[] }) {
  const t = useT();
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "busy" | "full" | "failed">("idle");

  const create = async () => {
    setStatus("busy");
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
      if (!res.ok) return setStatus(res.status === 409 ? "full" : "failed");
      const { id } = (await res.json()) as { id: string };
      router.push(`/team/${teamId}/boards/${id}`);
    } catch {
      setStatus("failed");
    }
  };

  return (
    <>
      <Button variant="secondary" size="sm" className="pointer-coarse:h-11" onClick={create} disabled={status === "busy"}>
        <LayoutDashboard aria-hidden className="h-3.5 w-3.5" />
        {t(status === "busy" ? "teamMap.toBoardBusy" : "teamMap.toBoard")}
      </Button>
      <span role="status" className="text-xs text-[var(--warning)] empty:hidden">
        {status === "full" ? t("teamMap.toBoardFull") : status === "failed" ? t("teamMap.toBoardFailed") : ""}
      </span>
    </>
  );
}
