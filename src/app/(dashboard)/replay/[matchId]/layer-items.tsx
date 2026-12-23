"use client";

import { useT } from "@/lib/i18n/client";
import { useReplayPlayer } from "@/stores/replay-player";
import { MenuCheck } from "./menu";
import { useReplayScreen } from "./replay-context";

/** What's drawn on the map, and the win-probability strip (off by default). */
export function LayerItems() {
  const t = useT();
  const { chance, setChance } = useReplayScreen();
  const layers = useReplayPlayer((s) => s.layers);
  const setLayer = useReplayPlayer((s) => s.setLayer);
  return (
    <>
      {(["names", "grenades", "sight"] as const).map((l) => (
        <MenuCheck key={l} checked={layers[l]} onChange={(on) => setLayer(l, on)}>
          {t(`replay2d.player.layer.${l}`)}
        </MenuCheck>
      ))}
      <MenuCheck checked={chance} onChange={setChance}>
        {t("replay2d.player.layer.chance")}
      </MenuCheck>
    </>
  );
}
