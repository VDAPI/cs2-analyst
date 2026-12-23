"use client";

import { useState } from "react";
import { ChevronRight, Trash2 } from "lucide-react";
import { Panel } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { NADE_VAR } from "@/components/team/play-map";
import { thrownIn, tokenNumbers } from "@/lib/canvas/board-draw";
import { clockText, endOf, parseClock, stepName, wayOf, type BoardNade, type BoardPlayer, type BoardSide, type BoardStep } from "@/lib/team/board";
import { placeAt, type BoardPlace } from "@/lib/team/board-place-name";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { NADE_KEY, NADE_LABEL } from "./tool-rail";

export const STEP_PANEL = "taktyka.krok";

const field =
  "w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] hover:border-[var(--border-hover)] focus:border-[var(--accent)] focus:outline-none";

/** The open step in words: its name, clock and note, then who does what. */
export function StepPanel({
  steps,
  step,
  ours,
  places,
  selectedId,
  onSelect,
  onChange,
  onDelete,
}: {
  steps: BoardStep[];
  step: number;
  ours: BoardSide | null;
  places: BoardPlace[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Null when the viewer can't edit. */
  onChange: ((patch: Partial<Pick<BoardStep, "name" | "note" | "clock">>, key: string) => void) | null;
  onDelete: (() => void) | null;
}) {
  const t = useT();
  const s = steps[step];
  const title = t("teamTactics.stepN", { n: step + 1 });
  const summary = [s.clock != null && clockText(s.clock), stepName(s)].filter(Boolean).join(" ");

  return (
    <Panel
      id={STEP_PANEL}
      title={title}
      summary={summary || undefined}
      stripSummary={s.clock != null ? clockText(s.clock) : undefined}
      actions={
        <span className="ml-auto flex items-center gap-1">
          {onChange ? <ClockField key={`${step}:${s.clock}`} value={s.clock} onChange={(clock) => onChange({ clock }, "")} /> : s.clock != null && <span className="font-mono text-lg font-semibold tabular-nums">{clockText(s.clock)}</span>}
          {onDelete && steps.length > 1 && (
            <button
              type="button"
              onClick={onDelete}
              aria-label={t("teamTactics.deleteStep")}
              title={t("teamTactics.deleteStep")}
              className="-mr-2 grid h-9 w-9 place-items-center rounded-md text-[var(--text-tertiary)] hover:text-[var(--mistake)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          )}
        </span>
      }
      bodyClassName="lg:overflow-y-auto"
      className="lg:min-h-0"
    >
      {onChange ? (
        <div className="grid gap-0.5 border-b border-[var(--border)] px-1 py-2 sm:px-3">
          <input
            value={s.name}
            onChange={(e) => onChange({ name: e.target.value.slice(0, 40) }, `name${step}`)}
            aria-label={t("teamTactics.stepName")}
            placeholder={t("teamTactics.stepName")}
            className={cn(field, "h-9 font-display text-lg font-semibold pointer-coarse:h-11")}
          />
          <textarea
            value={s.note ?? ""}
            onChange={(e) => onChange({ note: e.target.value.slice(0, 400) }, `note${step}`)}
            rows={2}
            aria-label={t("teamTactics.note")}
            placeholder={t("teamTactics.note")}
            className={cn(field, "block resize-none py-1.5 text-base leading-snug [field-sizing:content] md:text-sm")}
          />
        </div>
      ) : (
        (s.note || stepName(s)) && (
          <div className="border-b border-[var(--border)] px-3 py-3 sm:px-5">
            {stepName(s) && <p className="font-display text-lg font-semibold">{s.name}</p>}
            {s.note && <p className="whitespace-pre-wrap text-sm leading-snug text-[var(--text-secondary)]">{s.note}</p>}
          </div>
        )
      )}
      <WhoDoesWhat steps={steps} step={step} ours={ours} places={places} selectedId={selectedId} onSelect={onSelect} />
    </Panel>
  );
}

function ClockField({ value, onChange }: { value: number | undefined; onChange: (clock: number | undefined) => void }) {
  const t = useT();
  const [text, setText] = useState(value != null ? clockText(value) : "");
  const save = () => {
    const next = text.trim() === "" ? undefined : parseClock(text);
    if (next === null) setText(value != null ? clockText(value) : "");
    else if (next !== value) onChange(next);
  };
  return (
    <input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      inputMode="numeric"
      maxLength={4}
      placeholder="1:40"
      aria-label={t("teamTactics.clock")}
      title={t("teamTactics.clock")}
      className="h-8 w-16 rounded-md border border-[var(--border-hover)] bg-transparent text-center font-mono text-base font-semibold tabular-nums text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none pointer-coarse:h-11"
    />
  );
}

const ROW = "col-span-2 grid min-h-11 min-w-0 grid-cols-subgrid items-center gap-x-3 px-3 sm:px-5";

/** One line per player of ours: what he throws where, and where he goes. */
function WhoDoesWhat({ steps, step, ours, places, selectedId, onSelect }: { steps: BoardStep[]; step: number; ours: BoardSide | null; places: BoardPlace[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const t = useT();
  const items = steps[step].items;
  const numbers = tokenNumbers(steps);
  const nades = items.filter((i): i is BoardNade => i.kind === "util" && thrownIn(steps, step, i.id));
  const loose = nades.filter((n) => !n.by || !items.some((i) => i.id === n.by));
  const players = items.filter((i): i is BoardPlayer => i.kind === "player" && (!ours || i.side === ours));
  // Without a side both teams stand there: only who does something is worth a line.
  const rows = ours ? players : players.filter((p) => wayOf(steps[step], p.id) || nades.some((n) => n.by === p.id));
  if (rows.length === 0 && loose.length === 0) return null;

  const nadeText = (n: BoardNade) => (
    <button key={n.id} type="button" onClick={() => onSelect(n.id)} aria-label={`${NADE_LABEL[n.type]} ${placeAt(places, [n.x, n.y]) ?? ""}`} className={cn("inline-flex min-h-7 items-center gap-1 rounded px-0.5 hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_2px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11", selectedId === n.id && "text-[var(--text-primary)] underline underline-offset-4")}>
      <b className="font-mono" style={{ color: NADE_VAR[n.type] }}>
        {NADE_KEY[n.type]}
      </b>
      {placeAt(places, [n.x, n.y])}
    </button>
  );

  return (
    // One name column for all rows, as wide as the longest nick.
    <ul aria-label={t("teamTactics.who")} className="grid grid-cols-[fit-content(62%)_minmax(0,1fr)] divide-y divide-[var(--border)]">
      {rows.map((p) => {
        const way = wayOf(steps[step], p.id);
        const to = way && placeAt(places, endOf(steps[step], p.id)!);
        const mine = nades.filter((n) => n.by === p.id);
        // Waiting at the spawn is no news, five times over.
        const at = placeAt(places, [p.x, p.y]);
        const here = mine.length === 0 && at && !/spawn/i.test(at) ? at : null;
        return (
          <li key={p.id} className={cn(ROW, selectedId === p.id && "bg-[var(--accent-muted)]")}>
            <button type="button" onClick={() => onSelect(p.id)} aria-pressed={selectedId === p.id} title={p.label.length > 2 ? p.label : undefined} className="flex min-h-11 min-w-0 items-center gap-2.5 text-left focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono text-xs font-bold text-[var(--on-accent)]" style={{ background: SIDE_VAR[p.side] }}>
                {numbers.get(p.id)}
              </span>
              {p.label.length > 2 && <span className="truncate text-sm font-semibold">{p.label}</span>}
            </button>
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] text-[var(--text-secondary)]">
              {mine.map(nadeText)}
              {way ? (
                <span className="flex min-w-0 items-center gap-0.5 text-[var(--text-primary)]">
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: SIDE_VAR[p.side] }} aria-hidden />
                  <span className="truncate">{to ?? t("teamTactics.moves")}</span>
                </span>
              ) : (
                here && <span className="truncate text-[var(--text-tertiary)]">{here}</span>
              )}
            </span>
          </li>
        );
      })}
      {loose.length > 0 && (
        <li className={ROW}>
          <span className="text-sm text-[var(--warning)]">{t("teamTactics.thrower")}</span>
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] text-[var(--text-secondary)]">{loose.map(nadeText)}</span>
        </li>
      )}
    </ul>
  );
}
