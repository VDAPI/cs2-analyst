import Link from "next/link";
import { CopySetpos } from "@/components/lineups/copy-setpos";
import { MasteryToggle } from "@/components/lineups/mastery-toggle";
import { InfoPopover } from "@/components/ui";
import { lineupName, setposCommand, type Lineup } from "@/lib/analysis/lineups";
import type { ThrowTechnique } from "@/lib/analysis/utility";
import { grenadeStyle } from "@/lib/canvas/palette";
import { floorOf, makeWorldToCanvas } from "@/lib/canvas/radar";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { MAP_CONFIGS } from "@/lib/utils/maps";

const TECH_KEY: Record<ThrowTechnique, MessageKey> = {
  stand: "lineups.techStand",
  walk: "lineups.techWalk",
  run: "lineups.techRun",
  jump: "lineups.techJump",
};

/** The day's lineups: from where to where on the radar, the command to copy, the rest under (i). */
export function TodayLineups({ lineups, map, t }: { lineups: Lineup[]; map: string; t: TFunction }) {
  if (lineups.length === 0) {
    return <p className="pl-[60px] pr-4 text-sm text-[var(--text-secondary)] sm:pl-[68px]">{t("trening.dzis.lineupsNone", { map: mapDisplayName(map) })}</p>;
  }
  return (
    <ul className="grid gap-3 px-3 pt-1 @[45rem]/studio:grid-cols-3 @[45rem]/studio:pl-[68px] @[45rem]/studio:pr-5">
      {lineups.map((l, i) => {
        const name = lineupName({ ...l, throwPlace: null }, i);
        const cmd = setposCommand(l);
        return (
          <li
            key={l.key}
            className="grid min-w-0 grid-cols-[120px_minmax(0,1fr)] overflow-hidden rounded-md border border-[var(--border)] @[45rem]/studio:grid-cols-1"
          >
            <Link
              href={`/lineups?map=${map}&tab=base&show=todo`}
              aria-label={name}
              className="block bg-[var(--canvas)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
            >
              <ThrowMap lineup={l} map={map} />
            </Link>
            <div className="flex min-w-0 flex-col justify-center gap-1 px-3 py-2">
              <p className="truncate text-sm font-semibold">{name}</p>
              <p className="truncate text-[13px] text-[var(--text-secondary)]">{t(TECH_KEY[l.technique])}</p>
              <div className="flex items-center gap-2">
                <CopySetpos command={cmd} />
                <InfoPopover label={t("trening.dzis.lineupInfo", { name })}>
                  <div className="space-y-2">
                    {(l.throwPlace || l.landPlace) && <p>{[l.throwPlace ?? "?", l.landPlace ?? "?"].join(" → ")}</p>}
                    <p className="font-mono text-xs text-[var(--text-secondary)]">
                      {l.side === "both" ? t("lineups.sideBoth") : l.side} · {t("lineups.samples", { n: l.samples, matches: l.matches })}
                    </p>
                    <code className="block break-all font-mono text-xs text-[var(--text-secondary)]">{cmd}</code>
                    <MasteryToggle map={map} lineupKey={l.key} initial={false} />
                  </div>
                </InfoPopover>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const RADAR = 1024;
const RATIO = 16 / 10;

/** The throw on its part of the radar: a dot where you stand, a circle where it lands. */
function ThrowMap({ lineup: l, map }: { lineup: Lineup; map: string }) {
  const config = MAP_CONFIGS[map];
  const at = makeWorldToCanvas(config, RADAR);
  const from = at(l.x, l.y, l.z);
  const to = at(l.land.x, l.land.y, l.land.z);
  // The throw with some map around it, never smaller than a third of the radar.
  const w = Math.min(RADAR, Math.max(RADAR / 3, Math.abs(from.x - to.x) + 160, (Math.abs(from.y - to.y) + 160) * RATIO));
  const h = w / RATIO;
  const x = (from.x + to.x - w) / 2;
  const y = (from.y + to.y - h) / 2;
  const u = w / 100;
  const lift = Math.hypot(to.x - from.x, to.y - from.y) * 0.15;
  const image = (floorOf(config, l.land.z) === "lower" && config.lower?.radarImage) || config.radarImage;
  return (
    <svg viewBox={`${x} ${y} ${w} ${h}`} className="block aspect-[16/10] h-full w-full" preserveAspectRatio="xMidYMid meet" aria-hidden>
      <image href={image} width={RADAR} height={RADAR} />
      <circle cx={to.x} cy={to.y} r={5 * u} fill={grenadeStyle(l.type).token} fillOpacity={0.55} stroke="var(--text-primary)" strokeWidth={u * 0.8} />
      <path
        d={`M${from.x},${from.y}Q${(from.x + to.x) / 2},${(from.y + to.y) / 2 - lift} ${to.x},${to.y}`}
        fill="none"
        stroke="var(--text-primary)"
        strokeWidth={u}
        strokeDasharray={`${u * 2.5} ${u * 2}`}
      />
      <circle
        cx={from.x}
        cy={from.y}
        r={2.8 * u}
        fill={l.side === "CT" ? "var(--ct-blue)" : l.side === "T" ? "var(--t-gold)" : "var(--text-primary)"}
        stroke="var(--canvas)"
        strokeWidth={u}
      />
    </svg>
  );
}
