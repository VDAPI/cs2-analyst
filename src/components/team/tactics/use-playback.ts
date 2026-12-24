"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { tokenNumbers } from "@/lib/canvas/board-draw";
import type { BoardSide, BoardStep } from "@/lib/team/board";
import type { StageFrame } from "./board-stage";
import { movePlayhead } from "./step-axis";

/** What moves next to the map while it plays: the playhead every frame, the lists only when a grenade goes up or lands. */
export function usePlayback(count: number) {
  const head = useRef<HTMLSpanElement>(null);
  const [flying, setFlying] = useState<string[]>([]);
  const onFrame = useCallback(
    (frame: StageFrame | null) => {
      movePlayhead(head.current, frame, count);
      const now = frame?.flying ?? [];
      setFlying((had) => (had.join() === now.join() ? had : now));
    },
    [count]
  );
  return { head, flying, onFrame };
}

const WIDE = "(min-width: 1024px)";

/** Is there a list next to the map (the `lg` layout)? */
export const useWide = () =>
  useSyncExternalStore(
    (changed) => {
      const mq = window.matchMedia(WIDE);
      mq.addEventListener("change", changed);
      return () => mq.removeEventListener("change", changed);
    },
    () => window.matchMedia(WIDE).matches,
    () => true
  );

/** Our player with this number; the same key again lets go of him. */
export function numbered(steps: BoardStep[], ours: BoardSide | null, key: string, had: string | null): string | null {
  const numbers = tokenNumbers(steps);
  const who = steps.flatMap((s) => s.items).find((i) => i.kind === "player" && (!ours || i.side === ours) && numbers.get(i.id) === key);
  return !who || who.id === had ? null : who.id;
}
