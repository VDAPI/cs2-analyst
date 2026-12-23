import Link from "next/link";
import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/** x, y on the 1024 px radar and where the player looks (degrees). */
const T_SIDE = [[640, 775, 180], [700, 792, 180], [700, 652, 190], [768, 640, 190], [545, 530, 120]];
const CT_SIDE = [[548, 782, -5], [470, 830, -20], [505, 625, 60], [322, 700, 20], [330, 560, 60]];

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

/** Left side of the register screen: a drawn 2D moment (an illustration, not match data) and the example report. */
export function AuthHero({ title, demoLabel, mapLabel }: { title: string; demoLabel: string; mapLabel: string }) {
  return (
    <>
      <div className="relative h-24 overflow-hidden bg-[var(--canvas)] md:h-56 lg:h-auto lg:min-h-[300px] lg:flex-1">
        <svg
          viewBox="75 500 950 360"
          preserveAspectRatio="xMidYMid slice"
          role="img"
          aria-label={mapLabel}
          className="absolute inset-0 h-full w-full"
        >
          <image href="/maps/de_mirage_radar.webp" width="1024" height="1024" />
          <circle cx="478" cy="700" r="46" fill="var(--smoke)" opacity=".6" />
          <circle cx="592" cy="640" r="44" fill="var(--smoke)" opacity=".6" />
          <g fill="none" stroke="var(--t-gold)" strokeWidth="4" strokeDasharray="10 9" opacity=".8">
            <path d="M800 760 L700 790 L640 775" />
            <path d="M770 640 L700 655" />
          </g>
          <Players at={T_SIDE} color="var(--t-gold)" />
          <Players at={CT_SIDE} color="var(--ct-blue)" />
          <circle cx="560" cy="772" r="60" fill="none" stroke="var(--accent-2)" strokeWidth="3" opacity=".9" />
        </svg>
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
