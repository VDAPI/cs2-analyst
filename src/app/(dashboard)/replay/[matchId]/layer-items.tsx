"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/client";
import { frameIndexAt } from "@/lib/replay/frames";
import { useReplayPlayer } from "@/stores/replay-player";
import { MenuCheck } from "./menu";
import { useReplayScreen } from "./replay-context";
import { roundChance } from "./round-chance";

/** Has this round a win-probability curve? Null while asking. Only the open menu asks. */
function useHasChance(): boolean | null {
  const { matchId } = useReplayScreen();
  const round = useReplayPlayer((s) => s.roundNumber);
  const [answer, setAnswer] = useState<{ round: number; has: boolean } | null>(null);
  useEffect(() => {
    let alive = true;
    void roundChance(matchId, round).then((series) => alive && setAnswer({ round, has: series !== null }));
    return () => {
      alive = false;
    };
  }, [matchId, round]);
  return answer?.round === round ? answer.has : null;
}

/** What's drawn on the map, and the win-probability strip (off by default). Only what this moment can show. */
export function LayerItems() {
  const t = useT();
  const { chance, setChance } = useReplayScreen();
  const layers = useReplayPlayer((s) => s.layers);
  const setLayer = useReplayPlayer((s) => s.setLayer);
  // The view cone belongs to the selected player, while they live.
  const watching = useReplayPlayer(
    (s) => !!s.selected && !!s.round?.frames.length && s.round.frames[frameIndexAt(s.round.frames, s.tick)].players.some((p) => p.steamId === s.selected && p.isAlive)
  );
  const hasChance = useHasChance();
  return (
    <>
      {(["names", "grenades", ...(watching ? (["sight"] as const) : [])] as const).map((l) => (
        <MenuCheck key={l} checked={layers[l]} onChange={(on) => setLayer(l, on)}>
          {t(`replay2d.player.layer.${l}`)}
        </MenuCheck>
      ))}
      {/* Nearly every round has it, so its place is kept while asking. */}
      {hasChance !== false && (
        <MenuCheck checked={chance} disabled={hasChance === null} onChange={setChance}>
          {t("replay2d.player.layer.chance")}
        </MenuCheck>
      )}
    </>
  );
}
