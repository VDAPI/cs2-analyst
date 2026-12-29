import { ArrowRight } from "lucide-react";
import { axisLanes, isCrowdTie } from "@/lib/findings/axis-lanes";
import type { Axis, AxisDot, Standing } from "@/lib/findings/numbers";
import type { TFunction } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { AxisNames } from "./axis-names";

/** Marker labels closer than this (% of the axis) would touch. */
const LABEL_GAP = 24;
/** Past this (%) a marker's label would run into the best player's name at the right end. */
const BEST_ROOM = 55;
/** The same on a phone, where the name takes half of the line. */
const BEST_ROOM_PHONE = 35;

/** One of the dots, also used in the legend: teammates are filled, opponents are rings. */
const DOT = {
  mate: "bg-[var(--text-secondary)]",
  rival: "border-[1.5px] border-[var(--text-tertiary)] bg-[var(--surface-1)]",
  crowd: "bg-[var(--text-secondary)] opacity-35",
} as const;

const ME_MARK = "border-[var(--text-primary)] bg-[var(--accent)]";
const RIVAL_MARK = "border-[var(--surface-1)] bg-[var(--text-primary)]";

/** Keeps a label inside the axis: anchored by its near edge at both ends. */
const labelStyle = (pos: number) => ({ left: `${pos}%`, transform: `translateX(-${Math.min(100, Math.max(0, pos))}%)` });

/** px of the two sizes; `gap` and `clear` in % of the axis at its narrowest (a phone). */
const SIZE = {
  small: { stack: 14, clear: 14, gap: 4.5, clearShare: 6.5 },
  large: { stack: 17, clear: 21, gap: 4.3, clearShare: 7 },
  crowd: { stack: 9, clear: 14, gap: 3, clearShare: 6.5 },
} as const;
/** Two big markers this close (%) sit above and below the line instead of on it. */
const TOUCHING = 6;
const APART = 9;

/**
 * Every player of the match on one line, better to the right: the player in
 * violet, teammates filled, opponents as rings, a tick at the middle of the
 * others and, once measured, one at the pro median. A second player to compare
 * with (`rival`) is a white dot of the same size.
 */
export function NumberAxis({
  axis,
  label,
  format,
  name,
  best,
  rival,
  crowd = false,
  large = false,
  className,
}: {
  axis: Axis;
  /** What a screen reader hears instead of the picture. */
  label: string;
  format: (value: number) => string;
  /** The player and his value ("Ferdek 40%"): what his dot says on a large axis. */
  name?: string;
  /** Who holds the best value ("najlepszy grom 6%"), under the right end when there is room. */
  best?: string;
  /** Position (0–100) of the second player. */
  rival?: number | null;
  /** Many matches behind the dots: small, faint, unnamed. */
  crowd?: boolean;
  /** The one axis a screen opens with; a tap on a dot names its player. */
  large?: boolean;
  className?: string;
}) {
  const { me, others, median, pro } = axis;
  const size = SIZE[large ? "large" : crowd ? "crowd" : "small"];
  const markers = [me, rival].filter((p) => p != null);
  const touching = markers.length > 1 && Math.abs(markers[0] - markers[1]) < TOUCHING;
  const lanes = axisLanes(others.map((d) => d.pos), markers, { gap: size.gap, clear: size.clearShare });
  const shift = lanes.map(({ lane, near }) => lane * (near ? size.clear + (touching ? APART - 4 : 0) : size.stack));
  const lastMark = Math.max(median.pos, pro?.pos ?? 0);
  // Neither under a mark's own label nor under a dot that hangs below the line.
  const bestFits = lastMark < BEST_ROOM && !lanes.some(({ lane }, i) => lane === 1 && others[i].pos > BEST_ROOM);
  const text = (d: AxisDot) => `${d.name} ${format(d.value)}`;
  const marker = (pos: number, y: number, tone: string) => (
    <span
      className={cn("absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-[0_0_0_2px_var(--surface-1)]", large ? "h-6 w-6" : "h-4 w-4", tone)}
      style={{ left: `${pos}%`, top: `calc(50% + ${y}px)` }}
    />
  );
  const picture = (
    <div role="img" aria-label={label} className={cn("relative", large ? "h-14" : "h-9")}>
      <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[var(--border-hover)]" />
      <span className="absolute bottom-0 top-1 w-0.5 -translate-x-1/2 bg-[var(--text-tertiary)]" style={{ left: `${median.pos}%` }} />
      {pro && <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[var(--accent)]" style={{ left: `${pro.pos}%` }} />}
      {rival != null && marker(rival, touching ? APART : 0, RIVAL_MARK)}
      {me != null && marker(me, touching ? -APART : 0, ME_MARK)}
      {/* After the markers, so none of them is ever cut to a crescent. */}
      {others.map((d, i) => (
        <span
          key={`${d.steamId}-${i}`}
          title={d.name && !large ? text(d) : undefined}
          className={cn(
            "absolute -translate-x-1/2 -translate-y-1/2 rounded-full",
            crowd ? "h-2 w-2" : large ? "h-3.5 w-3.5" : "h-2.5 w-2.5",
            crowd ? DOT.crowd : d.mate ? DOT.mate : DOT.rival
          )}
          style={{ left: `${d.pos}%`, top: `calc(50% + ${shift[i]}px)` }}
        />
      ))}
    </div>
  );
  return (
    <div className={cn("min-w-0", className)}>
      {large && !crowd ? (
        <AxisNames
          dots={[
            ...(me != null && name ? [{ pos: me, y: touching ? -APART : 0, text: name }] : []),
            ...others.map((d, i) => ({ pos: d.pos, y: shift[i], text: text(d) })),
          ]}
        >
          {picture}
        </AxisNames>
      ) : (
        picture
      )}
      <div aria-hidden className="relative h-4 whitespace-nowrap font-mono text-xs leading-4 text-[var(--text-tertiary)]">
        {(!pro || Math.abs(pro.pos - median.pos) >= LABEL_GAP) && (
          <span className="absolute" style={labelStyle(median.pos)}>
            {format(median.value)}
          </span>
        )}
        {pro && (
          <span className="absolute text-[var(--accent-hover)]" style={labelStyle(pro.pos)}>
            pro {format(pro.value)}
          </span>
        )}
        {best && bestFits && <span className={cn("absolute right-0 font-sans text-[13px]", lastMark >= BEST_ROOM_PHONE && "max-sm:hidden")}>{best}</span>}
      </div>
    </div>
  );
}

/** What the marks mean; `pro` only when some axis on the screen has one. */
export function AxisLegend({
  name,
  rival,
  crowd = false,
  pro = false,
  t,
  className,
}: {
  name: string;
  /** The second player, when the axes have one. */
  rival?: string;
  crowd?: boolean;
  pro?: boolean;
  t: TFunction;
  className?: string;
}) {
  const item = (mark: string, text: string) => (
    <span className="flex min-w-0 items-center gap-1.5">
      <span aria-hidden className={cn("inline-block shrink-0", mark)} />
      <span className="truncate">{text}</span>
    </span>
  );
  return (
    <p className={cn("flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]", className)}>
      {item(cn("h-3 w-3 rounded-full border-2", ME_MARK), name)}
      {rival && item(cn("h-3 w-3 rounded-full border-2", RIVAL_MARK), rival)}
      {crowd ? (
        item(cn("h-2 w-2 rounded-full", DOT.crowd), t("raport.mechanika.numbers.everyone"))
      ) : (
        <>
          {item(cn("h-2.5 w-2.5 rounded-full", DOT.mate), t("raport.mechanika.numbers.mates"))}
          {item(cn("h-2.5 w-2.5 rounded-full", DOT.rival), t("raport.mechanika.numbers.rivals"))}
        </>
      )}
      {item("h-3.5 w-0.5 bg-[var(--text-tertiary)]", t("raport.mechanika.numbers.middle"))}
      {pro && item("h-3.5 w-0.5 bg-[var(--accent)]", t("raport.mechanika.numbers.pro"))}
      <span className="flex items-center gap-1.5">
        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("raport.mechanika.numbers.direction")}
      </span>
    </p>
  );
}

/** "3. z 10"; equal values share their places: "3–4. z 10", and many of them are just "jak 8 innych". Against many matches: "lepiej niż 72%". */
export const standingText = (s: Standing, t: TFunction, crowd = false) =>
  crowd
    ? s.beats < 50
      ? t("raport.mechanika.numbers.behind", { n: 100 - s.beats })
      : t("raport.mechanika.numbers.beats", { n: s.beats })
    : isCrowdTie(s)
      ? t("raport.mechanika.numbers.tie", { n: s.to - s.from })
      : t("raport.mechanika.numbers.place", { place: s.from === s.to ? s.from : `${s.from}–${s.to}`, of: s.of });

/** The place of the player, its text flush with the right edge; coloured only when the difference is more than chance. */
export function StandingTag({ standing, out, t, crowd = false, className }: { standing: Standing; out: "best" | "worst" | null; t: TFunction; crowd?: boolean; className?: string }) {
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded py-0.5 text-[13px] font-semibold tabular-nums [&]:font-mono",
        out === "worst"
          ? "-mr-1.5 bg-[var(--warning-muted)] px-1.5 text-[var(--warning)]"
          : out === "best"
            ? "-mr-1.5 bg-[var(--accent-2-muted)] px-1.5 text-[var(--accent-2)]"
            : "font-medium text-[var(--text-secondary)]",
        className
      )}
    >
      {standingText(standing, t, crowd)}
    </span>
  );
}

/** A number with its unit in small type: "32 ms". A percent or degree sign stays part of the number. */
export function Amount({ text }: { text: string }) {
  const [, number, unit] = /^(.*\d)\s+(\D+)$/.exec(text) ?? [];
  return unit ? (
    <>
      {number}
      <span className="ml-[0.2em] text-[0.6em] font-medium leading-none tracking-normal text-[var(--text-secondary)] [&]:font-sans">{unit}</span>
    </>
  ) : (
    text
  );
}
