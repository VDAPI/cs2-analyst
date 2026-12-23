import { ReplayLink } from "@/components/studio";
import type { RoutineMoment } from "@/lib/training/routine";
import { cn } from "@/lib/utils/cn";

/** "Mirage R3 0:24": which moment a replay button opens. */
export function MomentName({ map, date, round, time, className }: { map: string; date: string | null; round: number; time?: string; className?: string }) {
  return (
    <span className={cn("text-[13px] leading-tight text-[var(--text-secondary)]", className)}>
      <span className="pr-0.5">
        {map}
        {date && <span className="whitespace-nowrap"> · {date}</span>}
      </span>{" "}
      <span className="whitespace-nowrap font-mono text-[var(--text-primary)]">
        R{round}
        {time && ` ${time}`}
      </span>
    </span>
  );
}

/** "Mirage R4 ▶": one of the player's own mistakes, opened in the 2D replay. */
export function TodayMoment({ moment: e }: { moment: RoutineMoment }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2">
      <MomentName map={e.map} date={e.date} round={e.roundNumber} />
      <ReplayLink
        size="icon"
        // Small to look at, 44 px to the finger.
        className="relative h-6 w-6 rounded after:absolute after:-inset-2 after:content-[''] pointer-coarse:h-7 pointer-coarse:w-7"
        target={{ matchId: e.matchId, round: e.roundNumber, tick: e.tick, player: e.steamId, finding: e.id }}
      />
    </span>
  );
}
