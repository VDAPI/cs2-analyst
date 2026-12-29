"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MomentMap, Panel, type MomentPlayer } from "@/components/studio";
import { Segmented } from "@/components/tools/segmented";
import { InfoPopover } from "@/components/ui";
import { ZoneMap, type ZoneMapLayer } from "@/components/maps/zone-map";
import { useMapRadar, useZoneScene } from "@/components/maps/zone-scene";
import type { Side } from "@/lib/analysis/duel-zones";
import { makeWorldToCanvas } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import type { Ground } from "@/lib/scouting/ground";
import { standout, type PlayerOnMap } from "@/lib/scouting/insights";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";
import type { MapView as View } from "./match-plan";

export const GROUND_PANEL = "scouting.map";

/** The map: where the opponents stand on CT and where our lineup wins its duels, per side. */
export function GroundPanel({ map, ground, them, picked, marked, onPick }: { /** The opponent the opened line is about. */ marked: string | null; map: string; ground: Ground | null; them: PlayerOnMap[]; picked: View | null; onPick: (view: View) => void }) {
  const t = useT();
  const standing = useMemo(() => dotsOf(map, them), [map, them]);
  const views: View[] = [...(ground ? (["T", "CT"] as const) : []), ...(standing.length > 0 ? (["them"] as const) : [])];
  const view = picked && views.includes(picked) ? picked : views[0];
  if (!view) return null;
  return (
    <Panel
      id={GROUND_PANEL}
      title={mapDisplayName(map)}
      className="grow-0"
      summary={standing.length > 0 ? standing.map((d) => d.name).join(", ") : undefined}
      actions={
        <>
          <InfoPopover label={t("scouting.how")}>
            {view === "them" ? t("scouting.howSpots") : ground && t("scouting.howGround", { n: ground.matches, names: ground.players.join(", ") })}
          </InfoPopover>
          {views.length > 1 && (
            <div className="ml-auto py-1">
              <Segmented<View>
                size="sm"
                label={t("scouting.mapView")}
                value={view}
                onChange={onPick}
                className="[&>button]:pointer-coarse:min-h-11"
                options={views.map((v) =>
                  v === "them" ? { value: v, label: t("scouting.viewThem") } : { value: v, label: t("scouting.viewUs", { side: v }), tone: v === "CT" ? "ct" : "t" }
                )}
              />
            </div>
          )}
        </>
      }
    >
      {view === "them" ? (
        <>
          <p className="border-b border-[var(--border)] px-3 py-3 text-sm font-semibold text-[var(--text-primary)] sm:px-5">{t("scouting.spotsTitle")}</p>
          <MomentMap
            radarImage={radarConfigFor(map)!.radarImage}
            players={standing}
            marks={standing.flatMap((d) => (d.nickname === marked ? [{ kind: "zone" as const, at: [d.x, d.y] as [number, number], radius: 48 }] : []))}
            label={them.flatMap((p) => (p.demo?.ctSpot ? [`${p.player.nickname}: ${p.demo.ctSpot.place}`] : [])).join(", ")}
            className="[--chrome:272px] lg:[--chrome:272px]"
          />
        </>
      ) : (
        ground && <Duels key={map} ground={ground} side={view} />
      )}
    </Panel>
  );
}

function dotsOf(map: string, them: PlayerOnMap[]): (MomentPlayer & { nickname: string })[] {
  const config = radarConfigFor(map);
  if (!config) return [];
  const toRadar = makeWorldToCanvas(config, 1024);
  const dots = them.flatMap((p) => {
    const spot = p.demo?.ctSpot;
    if (!spot?.at) return [];
    const at = toRadar(...spot.at);
    return [{ nickname: p.player.nickname, name: `${p.player.nickname} ${spot.rounds}/${spot.of}`, x: at.x, y: at.y }];
  });
  // Next to each other on one height: the names go outwards, else towards the middle of the map.
  return dots.map((d) => {
    const beside = dots.find((o) => o !== d && Math.abs(o.y - d.y) < 40 && Math.abs(o.x - d.x) < 420);
    return { ...d, side: "CT" as const, nameLeft: beside ? d.x < beside.x || (d.x === beside.x && dots.indexOf(d) < dots.indexOf(beside)) : d.x > 512 };
  });
}

function Duels({ ground, side }: { ground: Ground; side: Side }) {
  const t = useT();
  const router = useRouter();
  const { map, shapes } = ground;
  const { balance, regions } = ground.sides[side];
  const [level, setLevel] = useState("upper");
  const [hover, setHover] = useState<string | null>(null);
  const radar = useMapRadar(map, level);
  const scene = useZoneScene(map, level, radar, shapes);
  const layer = useMemo<ZoneMapLayer>(() => ({ kind: "balance", balance, regions }), [balance, regions]);
  return (
    <>
      {/* What stands out is already in the plan, with its numbers. */}
      <p className="border-b border-[var(--border)] px-3 py-3 text-sm text-[var(--text-secondary)] sm:px-5">
        <b className="font-semibold text-[var(--text-primary)]">{t(ground.by.length === 1 ? "scouting.duelsOne" : "scouting.duelsTitle", { name: ground.by[0], side, mean: `${Math.round(balance.mean * 100)}%` })}</b>
        {!standout({ mean: balance.mean, regions }, side) && ` ${t("scouting.groundEven")}`}
      </p>
      {radar.mode === "switch" && (
        <div className="flex justify-end border-b border-[var(--border)] px-3 py-1 sm:px-5">
          <Segmented
            size="sm"
            label={t("heatmaps.floor")}
            value={level}
            onChange={setLevel}
            options={[
              { value: "upper", label: t("calloutMap.upper") },
              { value: "lower", label: t("calloutMap.lower") },
            ]}
          />
        </div>
      )}
      <ZoneMap
        mapName={mapDisplayName(map)}
        radar={radar}
        level={level}
        scene={scene}
        layer={layer}
        hover={hover}
        onHover={setHover}
        onPlace={(place) => router.push(`/heatmaps/map/${map}?${new URLSearchParams({ side, zone: place })}`)}
        onPoint={() => undefined}
        hint={null}
        label={t("scouting.viewUs", { side })}
      />
    </>
  );
}
