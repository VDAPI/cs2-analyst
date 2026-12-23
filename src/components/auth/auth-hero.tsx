import Link from "next/link";
import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/** x, y on the 1024 px radar (all on walkable floor: check on a screenshot after a radar change) and where the player looks (degrees). */
const T_SIDE = [[745, 790, 105], [815, 845, 180], [690, 665, 140], [808, 690, 180], [880, 790, 170]];
const CT_SIDE = [[545, 820, -45], [430, 862, -20], [495, 640, 60], [280, 725, 90], [277, 630, 80]];
/** The closer crop of a phone keeps only players that fit in it whole. */
const CT_CLOSE = [[545, 820, -45], [600, 690, 20]];

function Players({ at, color }: { at: number[][]; color: string }) {
  return at.map(([x, y, yaw], i) => (
    <g key={i} transform={`translate(${x} ${y})`}>
      <path d="M0 0 L62 -26 A68 68 0 0 1 62 26Z" transform={`rotate(${yaw})`} fill={color} opacity=".16" />
      <circle r="17" fill={color} stroke="var(--on-accent)" strokeWidth="3" />
      <text y="6" textAnchor="middle" fontSize="17" fontWeight="700" fill="var(--on-accent)" className="font-mono">
        {i + 1}
      </text>
    </g>
  ));
}

function Scene({ viewBox, ct, label, className }: { viewBox: string; ct: number[][]; label: string; className: string }) {
  return (
    <svg viewBox={viewBox} preserveAspectRatio="xMidYMid slice" role="img" aria-label={label} className={cn("absolute inset-0 h-full w-full", className)}>
      <image href="/maps/de_mirage_radar.webp" width="1024" height="1024" />
      <circle cx="520" cy="705" r="42" fill="var(--smoke)" opacity=".6" />
      <circle cx="372" cy="862" r="32" fill="var(--smoke)" opacity=".6" />
      <g fill="none" stroke="var(--t-gold)" strokeWidth="4" strokeDasharray="10 9" opacity=".8">
        <path d="M745 790 L728 850 L668 851 L668 805 L625 780" />
        <path d="M690 665 L645 700 L612 740" />
      </g>
      <Players at={T_SIDE} color="var(--t-gold)" />
      <Players at={ct} color="var(--ct-blue)" />
    </svg>
  );
}

/** Left side of the register screen: a drawn 2D moment (an illustration, not match data) and the example report. */
export function AuthHero({ title, demoLabel, mapLabel }: { title: string; demoLabel: string; mapLabel: string }) {
  return (
    <>
      <div className="relative h-[150px] overflow-hidden bg-[var(--canvas)] md:h-72 lg:h-auto lg:min-h-[300px] lg:flex-1">
        <Scene viewBox="425 645 514 220" ct={CT_CLOSE} label={mapLabel} className="md:hidden" />
        <Scene viewBox="90 570 880 335" ct={CT_SIDE} label={mapLabel} className="max-md:hidden" />
      </div>
      <div className="flex flex-col px-4 pt-2 md:flex-row md:items-center md:justify-between md:gap-4 md:border-t md:border-[var(--border)] md:px-6 md:py-4">
        <p className="font-display text-xl font-semibold text-[var(--text-primary)] md:text-[28px]">{title}</p>
        <Link
          href="/demo"
          className={cn(
            buttonVariants({ variant: "secondary" }),
            "max-md:h-11 max-md:justify-start max-md:border-0 max-md:bg-transparent max-md:px-0 max-md:text-[var(--accent)] md:shrink-0"
          )}
        >
          {demoLabel}
        </Link>
      </div>
    </>
  );
}
