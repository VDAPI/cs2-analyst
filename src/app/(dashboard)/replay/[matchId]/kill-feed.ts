/** The kill list's rows: kills and what happened to the bomb, in order. Pure, covered by scripts/test-round-state.ts. */
import type { RoundKill } from "@/lib/replay/round-state";
import { TICK_RATE, type ReplayBombEvent } from "@/lib/replay/types";

export type FeedEvent =
  | { kind: "kill"; tick: number; kill: RoundKill }
  | { kind: "bomb"; tick: number; type: ReplayBombEvent["type"]; site: string | null };

/** The explosion or defuse can be stored a few ticks after the round's end. */
const END_SLACK = TICK_RATE / 2;

export function killFeed(kills: RoundKill[], bombs: ReplayBombEvent[], end: number): FeedEvent[] {
  const plant = bombs.find((b) => b.type === "PLANTED" && b.tick <= end);
  const result = plant && bombs.find((b) => b.type !== "PLANTED" && b.tick >= plant.tick && b.tick <= end + END_SLACK);
  return [
    ...[plant, result].flatMap((b): FeedEvent[] =>
      b ? [{ kind: "bomb", tick: Math.min(end, b.tick), type: b.type, site: b.site }] : []
    ),
    ...kills.map((kill): FeedEvent => ({ kind: "kill", tick: kill.tick, kill })),
  ].sort((a, b) => a.tick - b.tick); // stable: the blast stands before the deaths it caused
}
