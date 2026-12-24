"use client";

import { useT } from "@/lib/i18n/client";
import { frameIndexAt } from "@/lib/replay/frames";
import { useReplayPlayer } from "@/stores/replay-player";
import { MenuCheck } from "./menu";
import { useReplayScreen } from "./replay-context";

/** What's drawn on the map, and the win-probability strip (off by default). */
export function LayerItems() {
  const t = useT();
  const { chance, setChance } = useReplayScreen();
  const layers = useReplayPlayer((s) => s.layers);
  const setLayer = useReplayPlayer((s) => s.setLayer);
  // The view cone belongs to the selected player, while they live.
  const watching = useReplayPlayer(
    (s) => !!s.selected && !!s.round?.frames.length && s.round.frames[frameIndexAt(s.round.frames, s.tick)].players.some((p) => p.steamId === s.selected && p.isAlive)
  );
  return (
    <>
      {(["names", "grenades", "sight"] as const).map((l) => (
        <MenuCheck key={l} checked={layers[l]} disabled={l === "sight" && !watching} onChange={(on) => setLayer(l, on)}>
          {t(`replay2d.player.layer.${l}`)}
        </MenuCheck>
      ))}
      <MenuCheck checked={chance} onChange={setChance}>
        {t("replay2d.player.layer.chance")}
      </MenuCheck>
    </>
  );
}
