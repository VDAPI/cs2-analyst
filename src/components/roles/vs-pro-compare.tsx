import { InfoPopover } from "@/components/ui";
import { Panel, PanelGroup, StudioColumns } from "@/components/studio";
import { prisma } from "@/lib/db/prisma";
import { rolePool, type NormSide } from "@/lib/norms/norms";
import { formatNormValue } from "@/lib/norms/view";
import { mapPlaceLookup, poolProfiles } from "@/lib/roles/persist";
import type { RoleSample } from "@/lib/roles/persist";
import { roleCounts, roleKey } from "@/lib/roles/view";
import {
  medianProfile,
  MIN_VS_MATCHES,
  profileNorms,
  spotAreas,
  spotSet,
  topDifferences,
  type ProfileMedians,
  type VsRow,
} from "@/lib/roles/vs-pro";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { getMapConfig } from "@/lib/utils/maps";
import { SpotsPanel, type SpotsView } from "./spots-map";
import { matchProfiles, playerTooFew, themTone, type VsContext } from "./vs-pro-context";
import { VsProDiffs } from "./vs-pro-diffs";
import { shortMetricLabel } from "./vs-pro-labels";
import { TimesSummary, VsProTimes } from "./vs-pro-times";

/** The first tab: biggest differences, the round's timing and the positions map. */
export async function VsProCompare({
  c,
  compared,
  score,
  sampleLabel,
  matchesLabel,
  resultsLabel,
  allProsHref,
}: {
  c: VsContext;
  compared: Array<VsRow | null>;
  score: { ok: number; of: number } | null;
  /** What is short: "30 występów" of the pool or "4 mecze" of a player. */
  sampleLabel: string;
  matchesLabel: (n: number) => string;
  resultsLabel: (n: number) => string;
  /** Back from one player to every pro. */
  allProsHref: string;
}) {
  const { t, map, side, vs, player, refPool } = c;
  // With every map selected the positions still need one: the map most rounds come from.
  const spotMap = map !== "all" ? map : (mostPlayed(c.yourSides) ?? mostPlayed(player?.sides ?? []));
  const spotSides: Array<Exclude<NormSide, "all">> = side === "all" ? ["CT", "T"] : [side];
  const [refProfiles, poolSpots, placeOf] = await Promise.all([
    player ? null : poolProfiles(prisma, { pool: refPool, side, map }),
    vs === "pro" ? Promise.all(spotSides.map(proSpots)) : [],
    spotMap ? mapPlaceLookup(prisma, spotMap) : null,
  ]);

  /** Pros on this map and side: those of the player's own role there once it has enough matches, otherwise every pro. */
  async function proSpots(s: Exclude<NormSide, "all">) {
    if (!spotMap) return null;
    const role = roleCounts(c.yourSides.filter((r) => r.map === spotMap && r.side === s).map((r) => r.role))[0]?.role;
    const [ofRole, ofAll] = await Promise.all([
      role ? poolProfiles(prisma, { pool: rolePool(role), side: s, map: spotMap }) : null,
      poolProfiles(prisma, { pool: "pro", side: s, map: spotMap }),
    ]);
    if (role && ofRole?.map === spotMap) return { profiles: ofRole.profiles, label: t("vsPro.proRole", { role: t(roleKey(role)) }) };
    return ofAll?.map === spotMap ? { profiles: ofAll.profiles, label: t("vsPro.pro") } : null;
  }

  // ─── Differences ───────────────────────────────────────
  const diffs = topDifferences(compared, { thin: c.thin });
  /** With a player picked their own median is shown, so the norm behind the tolerance needs no note. */
  const noteOf = (r: VsRow): string | null => {
    if (!r.norm || player) return null;
    if (r.norm.pool !== refPool) return t("vsPro.diffs.widePool");
    return c.onMap && r.norm.map !== map ? t("vsPro.diffs.wideMap") : null;
  };
  const few = c.yourMatches < MIN_VS_MATCHES;
  let empty = t("vsPro.diffs.noNorm");
  let action: { href: string; label: string } | null = null;
  if (few) {
    empty = t("vsPro.few", { n: c.yourMatches, min: MIN_VS_MATCHES });
    action = { href: "/upload", label: t("vsPro.upload") };
  } else if (player && playerTooFew(c)) {
    empty = t("vsPro.fewPlayer", { n: player.matches, min: MIN_VS_MATCHES, name: player.name });
    action = { href: allProsHref, label: t("vsPro.allPros") };
  } else if (compared.some((r) => r?.stands != null)) {
    empty = score ? t("vsPro.diffs.allWithin", { ...score }) : t("vsPro.diffs.noneClear");
  }
  const tone = themTone(c);
  const first = diffs[0];
  const firstNumbers = first && (
    <>
      <span className={first.verdict === "worse" ? "text-[var(--mistake)]" : undefined}>{formatNormValue(first.you, first.unit)}</span>
      <span className={tone}>{formatNormValue(first.them, first.unit)}</span>
    </>
  );
  const diffsPanel = (
    <Panel
      id="vspro.diffs"
      title={t("vsPro.diffs.title")}
      className="grow-0"
      summary={
        first && (
          <>
            <span className="truncate font-sans text-[13px] font-normal text-[var(--text-secondary)]">{shortMetricLabel(t, first.metric, first.situation)}</span>
            {/* A phone has room for the name of the biggest difference only. */}
            <span className="flex gap-3 max-sm:hidden">{firstNumbers}</span>
          </>
        )
      }
      stripSummary={firstNumbers}
      actions={
        <InfoPopover label={t("vsPro.diffs.how")} className="ml-auto">
          <div className="space-y-2">
            <p>{t("vsPro.diffs.info")}</p>
            {player && <p>{t("vsPro.diffs.infoPlayer")}</p>}
            {c.thin && diffs.length > 0 && <p>{t("vsPro.diffs.thin", { matches: sampleLabel })}</p>}
          </div>
        </InfoPopover>
      }
    >
      <VsProDiffs
        rows={diffs}
        themLabel={c.themShort}
        lime={vs !== "rank"}
        empty={empty}
        emptyAction={action}
        noteOf={noteOf}
        t={t}
      />
    </Panel>
  );

  // ─── Timing ────────────────────────────────────────────
  const you = medianProfile(matchProfiles(c.yourSides));
  const them = player ? medianProfile(matchProfiles(player.sides)) : mediansOf(profileNorms(refProfiles?.profiles ?? []));
  const timesPanel = (
    <Panel
      id="vspro.times"
      title={t("vsPro.times.title")}
      className="grow-0"
      summary={<TimesSummary you={you} t={t} />}
      actions={
        <InfoPopover label={t("vsPro.times.how")} className="ml-auto">
          {t("vsPro.times.info")}
        </InfoPopover>
      }
    >
      <VsProTimes you={you} them={them} themLabel={c.themShort} lime={vs !== "rank"} t={t} />
    </Panel>
  );

  // ─── Positions ─────────────────────────────────────────
  const views = spotMap ? spotViews() : [];
  function spotViews(): SpotsView[] {
    return spotSides.map((s, i) => {
      const mineRows = matchProfiles(c.yourSides.filter((r) => r.map === spotMap && r.side === s));
      const theirRows = player
        ? matchProfiles(player.sides.filter((r) => r.map === spotMap && r.side === s))
        : (poolSpots[i]?.profiles ?? []);
      const [mine, theirs] = [spotSet(mineRows), spotSet(theirRows)];
      const matches = new Set(mineRows.map((r) => r.match)).size;
      return {
        side: s,
        themLabel: poolSpots[i]?.label ?? c.themShort,
        themSample: theirs ? (player ? matchesLabel(theirs.matches) : resultsLabel(theirs.matches)) : "",
        matches: matchesLabel(matches),
        areas: spotAreas(mine, theirs, placeOf),
        youFew: mine == null,
        them: vs === "rank" ? "rank" : theirs ? "shown" : "few",
      };
    });
  }
  const config = spotMap ? getMapConfig(spotMap) : null;

  if (!spotMap || views.every((v) => v.areas.length === 0)) {
    return (
      <PanelGroup panels={["vspro.diffs", "vspro.times"]}>
        {diffsPanel}
        {timesPanel}
      </PanelGroup>
    );
  }
  return (
    <StudioColumns
      left={{
        panels: ["vspro.diffs", "vspro.times"],
        content: (
          <>
            {diffsPanel}
            {timesPanel}
          </>
        ),
      }}
      right={{
        panels: ["vspro.map"],
        content: (
          <SpotsPanel
            // A new map or side starts from its own default view.
            key={`${spotMap}|${side}`}
            mapRaw={spotMap}
            mapName={mapDisplayName(spotMap)}
            mapConfig={
              config
                ? { posX: config.posX, posY: config.posY, scale: config.scale, width: config.width, height: config.height, radarImage: config.radarImage }
                : null
            }
            views={views}
          />
        ),
      }}
    />
  );
}

const mediansOf = (stats: ReturnType<typeof profileNorms>): ProfileMedians =>
  Object.fromEntries(Object.entries(stats).map(([k, s]) => [k, s?.p50 ?? null])) as ProfileMedians;

/** The map with most rows. */
function mostPlayed(rows: RoleSample[]): string | null {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.map, (n.get(r.map) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
