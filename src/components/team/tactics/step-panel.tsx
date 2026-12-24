"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Panel } from "@/components/studio";
import { clockText, parseClock, stepName, type BoardSide, type BoardStep } from "@/lib/team/board";
import type { BoardPlace } from "@/lib/team/board-place-name";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { StepTasks } from "./step-tasks";

export const STEP_PANEL = "taktyka.krok";

const field =
  "w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] hover:border-[var(--border-hover)] focus:border-[var(--accent)] focus:outline-none";

/** The open step in words: its name, clock and note, then who does what. */
export function StepPanel({
  steps,
  step,
  ours,
  places,
  focus,
  selectedId,
  flying,
  onSelect,
  onChange,
  onClock,
  onDelete,
}: {
  steps: BoardStep[];
  step: number;
  ours: BoardSide | null;
  places: BoardPlace[];
  focus: string | null;
  selectedId: string | null;
  flying: string[];
  onSelect: (id: string) => void;
  /** Null when the viewer can't edit. */
  onChange: ((patch: Partial<Pick<BoardStep, "name" | "note">>, key: string) => void) | null;
  onClock: (clock: number | undefined) => void;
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
          {onChange ? <ClockField key={`${step}:${s.clock}`} value={s.clock} onChange={onClock} /> : s.clock != null && <span className="font-mono text-lg font-semibold tabular-nums">{clockText(s.clock)}</span>}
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
      <StepTasks steps={steps} step={step} ours={ours} places={places} focus={focus} selectedId={selectedId} flying={flying} onSelect={onSelect} />
    </Panel>
  );
}

/** A time on the round clock: "1:38", empty for none. */
export function ClockField({ value, label = "teamTactics.clock", onChange }: { value: number | undefined; label?: MessageKey; onChange: (clock: number | undefined) => void }) {
  const t = useT();
  const [text, setText] = useState(value != null ? clockText(value) : "");
  const save = () => {
    const next = text.trim() === "" ? undefined : parseClock(text);
    if (next === null) setText(value != null ? clockText(value) : "");
    else if (next == null ? value != null : value == null || clockText(next) !== clockText(value)) onChange(next);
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
      aria-label={t(label)}
      title={t(label)}
      className="h-8 w-16 rounded-md border border-[var(--border-hover)] bg-transparent text-center font-mono text-base font-semibold tabular-nums text-[var(--text-primary)] placeholder:font-normal placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none pointer-coarse:h-11"
    />
  );
}
