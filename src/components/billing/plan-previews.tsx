import type { ReactNode } from "react";
import { LayoutDashboard, Map as MapIcon, Pencil, Target, type LucideIcon } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import { FAST_HIT_S } from "@/lib/team/antistrat";
import { getMapConfig } from "@/lib/utils/maps";
import { cn } from "@/lib/utils/cn";

/**
 * The four team tools drawn as small pictures for the Team card on /pricing.
 * Sample data, labelled so on the card; no canvas and no client code.
 */

const REPLAY_MAP = "de_mirage";
/** Players and routes in radar pixels (1024 × 1024), all on walkable floor: check on a screenshot after a radar change. */
const PLAYERS: ["T" | "CT", number, number][] = [
  ["T", 690, 665],
  ["T", 745, 672],
  ["T", 672, 780],
  ["T", 765, 790],
  ["T", 850, 570],
  ["CT", 545, 820],
  ["CT", 455, 640],
  ["CT", 490, 745],
  ["CT", 565, 740],
  ["CT", 385, 640],
];
/** Percent of rounds won per map, as on the team dashboard. */
const MAP_ROUNDS: [string, number][] = [
  ["de_mirage", 58],
  ["de_inferno", 52],
  ["de_nuke", 41],
  ["de_ancient", 55],
];

function Dot({ x, y, r, side, children }: { x: number; y: number; r: number; side: "T" | "CT"; children: ReactNode }) {
  return (
    <>
      <circle cx={x} cy={y} r={r} fill={side === "T" ? "var(--t-gold)" : "var(--ct-blue)"} stroke="var(--canvas)" strokeWidth={r / 6} />
      <text
        x={x}
        y={y + r * 0.4}
        textAnchor="middle"
        fontSize={r * 1.12}
        fill="var(--on-accent)"
        className="font-mono font-bold"
      >
        {children}
      </text>
    </>
  );
}

function Tile({ icon: Icon, name, note, className, children }: { icon: LucideIcon; name: string; note?: string; className?: string; children: ReactNode }) {
  return (
    <figure className={cn("flex min-w-0 flex-col bg-[var(--surface-1)]", className)}>
      <div aria-hidden className="relative flex min-w-0 flex-1 flex-col justify-center overflow-hidden bg-[var(--canvas)]">
        {children}
      </div>
      <figcaption className="flex min-h-11 items-center gap-2 border-t border-[var(--border)] px-3 py-2 text-[13px] font-semibold text-[var(--text-primary)]">
        <Icon className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden />
        <span className="min-w-0">{name}</span>
        {note && <span className="ml-auto text-right text-xs font-normal text-[var(--text-tertiary)]">{note}</span>}
      </figcaption>
    </figure>
  );
}

export async function PlanPreviews() {
  const { t } = await getT();
  // What the rival report measures (src/lib/team/antistrat.ts): the site hit and the pace.
  const rival: [string, number][] = [
    [t("antistrat.siteA"), 38],
    [t("antistrat.siteB"), 62],
    [t("billing.previewFast", { s: FAST_HIT_S }), 45],
  ];
  return (
    <div className="grid min-w-0 grid-cols-2 gap-px bg-[var(--border)] md:grid-cols-[2fr_1.15fr] md:grid-rows-3">
      <Tile icon={MapIcon} name={t("billing.previewReplay")} note={t("billing.previewSample")} className="max-md:col-span-2 md:row-span-3">
        <svg viewBox="280 245 590 640" preserveAspectRatio="xMidYMax slice" className="h-[190px] w-full md:absolute md:inset-0 md:h-full">
          <image href={getMapConfig(REPLAY_MAP)?.radarImage} width="1024" height="1024" opacity="0.75" />
          <g fill="none" stroke="var(--t-gold)" strokeWidth="4" strokeDasharray="9 8">
            <path d="M850 570L810 605L808 685L745 672L690 665" />
            <path d="M765 790L735 850L668 851L672 780" />
          </g>
          <g fill="var(--smoke)" fillOpacity="0.4" stroke="var(--smoke)" strokeWidth="2">
            <circle cx="510" cy="690" r="32" />
            <circle cx="400" cy="862" r="32" />
          </g>
          {PLAYERS.map(([side, x, y], i) => (
            <Dot key={i} side={side} x={x} y={y} r={18}>
              {(i + 1) % 10}
            </Dot>
          ))}
        </svg>
        <div className="absolute inset-x-3 bottom-2.5 h-[5px] rounded-full bg-[var(--surface-4)]">
          <div className="h-full w-[58%] rounded-full bg-[var(--accent)]" />
          {["22%", "41%"].map((left) => (
            <span key={left} style={{ left }} className="absolute -top-[3px] h-[11px] w-[3px] rounded-sm bg-[var(--mistake)]" />
          ))}
          <span className="absolute left-[58%] top-[-3px] h-[11px] w-[11px] rounded-full bg-[var(--text-primary)]" />
        </div>
      </Tile>

      <Tile icon={Target} name={t("billing.previewAntistrat")}>
        <div className="grid gap-[5px] p-2.5 md:px-3.5">
          <span className="label-overline text-xs text-[var(--text-tertiary)]">{t("billing.previewRivalSide")}</span>
          {rival.map(([name, share]) => (
            <div key={name} className="relative flex h-[22px] items-center justify-between overflow-hidden rounded-[5px] bg-[var(--surface-2)] px-2.5 text-xs text-[var(--text-primary)]">
              <span className="absolute inset-y-0 left-0 border-l-[3px] border-[var(--t-gold)] bg-[var(--t-gold-muted)]" style={{ width: `${share}%` }} />
              <span className="relative">{name}</span>
              <b className="relative font-mono font-semibold">{share}%</b>
            </div>
          ))}
        </div>
      </Tile>

      <Tile icon={LayoutDashboard} name={t("billing.previewPanel")}>
        <div className="grid gap-[5px] p-2.5 md:px-3.5">
          <span className="label-overline text-xs text-[var(--text-tertiary)]">{t("billing.previewMapRounds")}</span>
          {MAP_ROUNDS.map(([map, won]) => (
            <div key={map} className="grid grid-cols-[48px_1fr_30px] items-center gap-1 text-xs leading-tight text-[var(--text-secondary)]">
              {getMapConfig(map)?.displayName}
              <span className="h-[7px] overflow-hidden rounded-full bg-[var(--surface-3)]">
                <span
                  className={cn("block h-full rounded-full", won < 50 ? "bg-[var(--text-tertiary)]" : "bg-[var(--good)]")}
                  style={{ width: `${won}%` }}
                />
              </span>
              <b className="text-right font-mono font-semibold text-[var(--text-primary)]">{won}%</b>
            </div>
          ))}
        </div>
      </Tile>

      <Tile icon={Pencil} name={t("billing.previewBoard")} className="max-md:col-span-2 max-md:flex-row-reverse max-md:*:flex-1 max-md:[&>figcaption]:border-0">
        <svg viewBox="0 0 160 84" className="h-[84px] w-full p-1.5 md:h-[104px]">
          <path d="M22 66C44 40 60 38 84 36M77 30l9 6-8 7" stroke="var(--accent)" strokeWidth="3" fill="none" />
          <path d="M34 74c40 4 70-6 92-30" stroke="var(--accent-2)" strokeWidth="3" fill="none" strokeDasharray="5 5" />
          <circle cx="108" cy="30" r="13" fill="var(--smoke)" fillOpacity="0.4" stroke="var(--smoke)" />
          <Dot side="T" x={18} y={58} r={9}>1</Dot>
          <Dot side="T" x={36} y={73} r={9}>2</Dot>
          <Dot side="CT" x={138} y={26} r={9}>6</Dot>
        </svg>
      </Tile>
    </div>
  );
}
