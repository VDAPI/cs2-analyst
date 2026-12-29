"use client";

import { ChevronRight, Users } from "lucide-react";
import { SIDE_VAR } from "@/components/studio/tones";
import { tokenNumbers } from "@/lib/canvas/board-draw";
import { clockText, endOf, playerIn, wayOf, type BoardNade, type BoardPlayer, type BoardSide, type BoardStep } from "@/lib/team/board";
import { placeAt, type BoardPlace } from "@/lib/team/board-place-name";
import { throwsOf } from "@/lib/team/board-time";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { NadeMark } from "./nade-counts";
import { NADE_LABEL } from "./nades";

interface StepTasksProps {
  steps: BoardStep[];
  step: number;
  ours: BoardSide | null;
  places: BoardPlace[];
  /** The player whose job is shown: the others' lines step back. */
  focus: string | null;
  selectedId?: string | null;
  /** Grenades in the air right now. */
  flying?: string[];
  /** A grenade or a player was picked. */
  onSelect: (id: string) => void;
  /** For a room looking at one screen. */
  big?: boolean;
}

const focusRing = "focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none";

export function PlayerDot({ number, side, small, open, away }: { number: string; side: BoardSide; small?: boolean; open?: boolean; /** Not in this step: an empty grey ring. */ away?: boolean }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-full border-2 font-mono text-xs font-bold", small ? "h-[22px] w-[22px]" : "h-6 w-6", away ? "border-dashed border-[var(--border-hover)] text-[var(--text-tertiary)]" : !open && "text-[var(--on-accent)]")}
      style={away ? undefined : open ? { borderColor: SIDE_VAR[side], color: SIDE_VAR[side] } : { background: SIDE_VAR[side], borderColor: SIDE_VAR[side] }}
    >
      {number}
    </span>
  );
}

/** Our players in this step; without a side both teams stand there, and only who does something is worth a line. */
export function stepPlayers(steps: BoardStep[], step: number, ours: BoardSide | null): BoardPlayer[] {
  const nades = throwsOf(steps, step);
  return steps[step].items.filter((i): i is BoardPlayer => i.kind === "player" && (ours ? i.side === ours : !!wayOf(steps[step], i.id) || nades.some((n) => n.by === i.id)));
}

/** Everybody of ours in the tactic, by number, whatever step they are in. */
const everyOurs = (steps: BoardStep[], ours: BoardSide | null): BoardPlayer[] => [
  ...new Map(steps.flatMap((s) => s.items.flatMap((i) => (i.kind === "player" && (!ours || i.side === ours) ? [[i.id, i] as const] : [])))).values(),
];

/** The open step in two lists: every grenade by the clock with who throws it, and where everybody goes. */
export function StepTasks({ steps, step, ours, places, focus, selectedId, flying = [], onSelect, big }: StepTasksProps) {
  const t = useT();
  const numbers = tokenNumbers(steps);
  const nades = throwsOf(steps, step);
  const players = stepPlayers(steps, step, ours);
  // Who is not in this step stays in the list, greyed: a missing number reads as a mistake.
  const gone = ours ? everyOurs(steps, ours).filter((p) => !players.some((q) => q.id === p.id)).slice(0, 5) : [];
  const timed = nades.some((n) => n.clock != null);
  const here = focus != null && !!playerIn(steps[step], focus);
  const back = (mine: boolean) => here && !mine && "opacity-35";

  return (
    <>
      {nades.length > 0 && (
        <ol aria-label={t("teamTactics.throws")} className="border-b border-[var(--border)] py-1.5">
          {nades.map((n) => {
            const by = n.by ? playerIn(steps[step], n.by) : undefined;
            const place = placeAt(places, [n.x, n.y]);
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => onSelect(n.id)}
                  aria-pressed={selectedId === n.id}
                  aria-label={[n.clock != null && clockText(n.clock), NADE_LABEL[n.type], place, by?.label ?? t("teamTactics.thrower")].filter(Boolean).join(" ")}
                  className={cn(
                    "flex w-full min-w-0 items-center gap-2.5 px-3 text-left transition-colors hover:bg-[var(--surface-3)] sm:px-5 pointer-coarse:h-11",
                    big ? "h-10 text-lg" : "h-8 text-sm",
                    focusRing,
                    back(n.by === focus),
                    (selectedId === n.id || flying.includes(n.id)) && "bg-[var(--accent-muted)]"
                  )}
                >
                  {timed && <span className={cn("shrink-0 font-mono font-semibold tabular-nums", big ? "w-14" : "w-10")}>{n.clock != null ? clockText(n.clock) : ""}</span>}
                  <NadeMark type={n.type} className="w-5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">{place ?? NADE_LABEL[n.type]}</span>
                  {by ? <PlayerDot number={numbers.get(by.id) ?? ""} side={by.side} small /> : <span className="text-[13px] text-[var(--warning)]">{t("teamTactics.thrower")}</span>}
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {players.length + gone.length > 0 && (
        <ul aria-label={t("teamTactics.who")} className="divide-y divide-[var(--border)]">
          {players.map((p) => {
            const to = wayOf(steps[step], p.id) && (placeAt(places, endOf(steps[step], p.id)!) ?? t("teamTactics.moves"));
            const at = placeAt(places, [p.x, p.y]);
            const mine = nades.filter((n) => n.by === p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onSelect(p.id)}
                  aria-pressed={focus === p.id}
                  title={p.label.length > 2 ? p.label : undefined}
                  className={cn("flex w-full min-w-0 items-center gap-2.5 px-3 text-left transition-colors hover:bg-[var(--surface-3)] sm:px-5 pointer-coarse:h-11", big ? "h-12 text-lg" : "h-10 text-sm", focusRing, back(focus === p.id), focus === p.id && "bg-[var(--accent-muted)]")}
                >
                  <PlayerDot number={numbers.get(p.id) ?? ""} side={p.side} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{p.label.length > 2 ? p.label : ""}</span>
                  {mine.length > 0 && (
                    <span className="flex shrink-0 gap-0.5 text-xs">
                      {mine.map((n) => (
                        <NadeMark key={n.id} type={n.type} />
                      ))}
                    </span>
                  )}
                  <span className={cn("flex max-w-[62%] shrink-0 items-center gap-0.5", !to && "text-[var(--text-tertiary)]")}>
                    {to && <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: SIDE_VAR[p.side] }} aria-hidden />}
                    <span className="truncate">{to || (at && !/spawn/i.test(at) ? at : "")}</span>
                  </span>
                </button>
              </li>
            );
          })}
          {gone.map((p) => (
            <li key={p.id} className={cn("flex min-w-0 items-center gap-2.5 px-3 text-[var(--text-tertiary)] sm:px-5 pointer-coarse:h-11", big ? "h-12 text-lg" : "h-10 text-sm")}>
              <PlayerDot number={numbers.get(p.id) ?? ""} side={p.side} away />
              <span className="min-w-0 truncate">
                {p.label.length > 2 && `${p.label} · `}
                {t("teamTactics.away")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Phones: a number per player over the time axis, and above them the picked one's job. */
export function TaskStrip({ steps, step, ours, places, focus, onFocus, onCast, className }: { steps: BoardStep[]; step: number; ours: BoardSide | null; places: BoardPlace[]; focus: string | null; onFocus: (id: string | null) => void; /** Opens the lineup, to swap who plays what. */ onCast?: () => void; className?: string }) {
  const t = useT();
  const numbers = tokenNumbers(steps);
  // Everybody of the tactic, not only who is left in this step: the buttons must not move while it plays.
  const all = everyOurs(steps, ours).slice(0, 7);
  const who = all.find((p) => p.id === focus);
  const now = who && playerIn(steps[step], who.id);
  const way = who && wayOf(steps[step], who.id);
  const to = way ? (placeAt(places, endOf(steps[step], who.id)!) ?? t("teamTactics.moves")) : null;
  const at = now && placeAt(places, [now.x, now.y]);
  const nades = who ? throwsOf(steps, step).filter((n) => n.by === who.id) : [];
  // The same grenade to the same place twice in a row is one thing to remember with two times.
  const jobs: Array<{ id: string; type: BoardNade["type"]; clocks: string[]; place: string | null }> = [];
  for (const n of nades) {
    const place = placeAt(places, [n.x, n.y]);
    const last = jobs[jobs.length - 1];
    const clocks = n.clock != null ? [clockText(n.clock)] : [];
    if (last && clocks.length > 0 && last.type === n.type && last.place === place) last.clocks.push(...clocks);
    else jobs.push({ id: n.id, type: n.type, clocks, place });
  }
  if (all.length === 0) return null;

  return (
    <div className={cn("border-t border-[var(--border)] bg-[var(--surface-1)]", className)}>
      {who && (
        // Two lines whatever the step: the map above must not change its size while it plays.
        <p aria-live="polite" className="flex min-h-16 flex-wrap content-center items-center gap-x-2.5 px-3 py-1.5 text-[15px] leading-6">
          <b className="max-w-[45%] truncate">{who.label.length > 2 ? who.label : t("teamTactics.playerN", { n: numbers.get(who.id) ?? "" })}</b>
          {!now && <span className="text-[var(--text-tertiary)]">{t("teamTactics.away")}</span>}
          {jobs.map(({ id, type, clocks, place }) => (
            <span key={id} className="flex items-center gap-1.5 whitespace-nowrap">
              {clocks.length > 0 && <span className="font-mono font-semibold tabular-nums">{clocks.join(" ")}</span>}
              <NadeMark type={type} />
              {place ?? NADE_LABEL[type]}
            </span>
          ))}
          {(to || (nades.length === 0 && at)) && (
            <span className="flex items-center gap-0.5 whitespace-nowrap">
              {to && <ChevronRight className="h-4 w-4" style={{ color: SIDE_VAR[who.side] }} aria-hidden />}
              {to ?? at}
            </span>
          )}
        </p>
      )}
      <div role="group" aria-label={t("teamTactics.who")} className="flex h-11 items-center justify-between gap-1 px-1">
        {all.map((p) => (
          <button key={p.id} type="button" aria-pressed={p.id === focus} aria-label={p.label.length > 2 ? p.label : t("teamTactics.playerN", { n: numbers.get(p.id) ?? "" })} onClick={() => onFocus(p.id === focus ? null : p.id)} className={cn("grid h-11 min-w-11 flex-1 place-items-center rounded-md", focusRing, focus && p.id !== focus && "opacity-60", p.id === focus && "bg-[var(--accent-muted)]")}>
            <PlayerDot number={numbers.get(p.id) ?? ""} side={p.side} open={!!focus && p.id !== focus} away={!playerIn(steps[step], p.id)} />
          </button>
        ))}
        {onCast && (
          <button type="button" onClick={onCast} aria-label={t("teamTactics.cast")} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-md text-[var(--text-secondary)]", focusRing)}>
            <Users className="h-5 w-5" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
