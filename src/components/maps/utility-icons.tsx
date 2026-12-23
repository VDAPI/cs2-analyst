import type { GrenadeKind } from "@/lib/analysis/utility";
import type { ThrowVerdict } from "@/lib/analysis/utility-verdict";
import { cn } from "@/lib/utils/cn";

/** Grenade shapes on a 24 × 24 grid, shared by the DOM icons and the map canvas. Shape = type, colour = verdict. */
export const GRENADE_PATH: Record<GrenadeKind, string> = {
  SMOKE: "M7 20a5.4 5.4 0 0 1-.7-10.7A6.3 6.3 0 0 1 18 9.6 5.3 5.3 0 0 1 17.6 20Z",
  FLASH: "M14 1 4 14h6l-2 9L20 9h-7z",
  HE: "M12 8a7.5 7.5 0 1 1 0 15 7.5 7.5 0 0 1 0-15ZM9 2h5v4H9zM15 2h5v2.5h-5z",
  MOLOTOV:
    "M12.5 1c.8 4.6 6.5 7 6.5 13.5a7 7 0 0 1-14 0c0-3.6 1.8-5.3 3-7.5.6 2 1.3 2.7 2.4 3.2C10.8 8 10.8 5 12.5 1Z",
  DECOY: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12Zm0 3.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z",
};

export const VERDICT_TOKEN: Record<ThrowVerdict, string> = {
  worked: "var(--good)",
  wasted: "var(--text-tertiary)",
  team: "var(--mistake)",
  none: "var(--smoke)",
};

/** Filled in the colour of its verdict; only an outline when nobody can tell. */
export function GrenadeIcon({ type, verdict, className }: { type: GrenadeKind; verdict?: ThrowVerdict; className?: string }) {
  const outline = verdict === "none" && { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinejoin: "round" as const };
  return (
    <svg
      aria-hidden
      viewBox={outline ? "-1 -1 26 26" : "0 0 24 24"}
      fill="currentColor"
      {...outline}
      className={cn("h-4 w-4 shrink-0", className)}
      style={verdict ? { color: VERDICT_TOKEN[verdict] } : undefined}
    >
      <path fillRule="evenodd" d={GRENADE_PATH[type]} />
    </svg>
  );
}

/** Share of worked / gave nothing / hit own team; with `waste` the worked part comes last and steps back. */
export function VerdictBar({
  worked,
  wasted,
  team,
  waste,
  className,
}: {
  worked: number;
  wasted: number;
  team: number;
  waste?: boolean;
  className?: string;
}) {
  const good = { n: worked, color: waste ? "var(--surface-3)" : "var(--good)" };
  const empty = [
    { n: wasted, color: waste ? "var(--text-tertiary)" : "var(--text-disabled)" },
    { n: team, color: "var(--mistake)" },
  ];
  // What is counted starts on the left, so bars under one another compare.
  const parts = (waste ? [...empty, good] : [good, ...empty]).filter((p) => p.n > 0);
  return (
    <span aria-hidden className={cn("flex h-2 min-w-0 gap-px overflow-hidden rounded-full", className)}>
      {parts.map((p) => (
        <i key={p.color} className="block" style={{ flexGrow: p.n, flexBasis: 0, backgroundColor: p.color }} />
      ))}
    </span>
  );
}
