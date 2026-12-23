"use client";

import { useId, useRef, useState } from "react";
import { Brush, Eraser, Redo2, Spline, Trash2, Undo2 } from "lucide-react";
import { MAX_CORNERS } from "@/lib/canvas/zone-mask";
import type { Zone } from "@/lib/team/zones";
import { useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui";
import { ToggleRow, ToolSelect } from "@/components/tools/segmented";
import { cn } from "@/lib/utils/cn";
import type { CalloutTool } from "./callout-canvas";
import type { ZoneDraft, ZoneFields } from "./callout-draft";
import { laneText } from "./callout-rows";
import type { CalloutPlace } from "./callout-types";

export interface CalloutOptions {
  ctSpots: string[];
  laneA: string[];
  laneB: string[];
}

export const BRUSH_RANGE = { min: 5, max: 48 };

interface ToolbarProps {
  tool: CalloutTool;
  onTool: (tool: CalloutTool) => void;
  brush: number;
  onBrush: (radius: number) => void;
  walls: boolean;
  onWalls: (on: boolean) => void;
  draft: ZoneDraft;
  corner: number | null;
  onUndo: () => void;
  onRedo: () => void;
  onDeleteCorner: () => void;
}

const TOOLS = [
  { value: "brush", icon: Brush, key: "calloutMap.brush" },
  { value: "eraser", icon: Eraser, key: "calloutMap.eraser" },
  { value: "corners", icon: Spline, key: "calloutMap.corners" },
] as const;

/** Brush, eraser and corners, with undo; sits right under the map. */
export function CalloutToolbar({ tool, onTool, brush, onBrush, walls, onWalls, draft, corner, onUndo, onRedo, onDeleteCorner }: ToolbarProps) {
  const t = useT();
  const empty = draft.points.length < 3;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] p-2">
      <div role="radiogroup" aria-label={t("calloutMap.tools")} className="flex gap-1">
        {TOOLS.map(({ value, icon: Icon, key }) => (
          <IconButton key={value} label={t(key)} role="radio" active={tool === value} disabled={value !== "brush" && empty} onClick={() => onTool(value)}>
            <Icon className="h-5 w-5" aria-hidden />
          </IconButton>
        ))}
      </div>
      <div className="ml-auto flex gap-1 md:order-3">
        <IconButton label={t("calloutMap.undo")} disabled={draft.past.length === 0} onClick={onUndo}>
          <Undo2 className="h-5 w-5" aria-hidden />
        </IconButton>
        <IconButton label={t("calloutMap.redo")} disabled={draft.future.length === 0} onClick={onRedo}>
          <Redo2 className="h-5 w-5" aria-hidden />
        </IconButton>
      </div>
      {tool === "corners" ? (
        <div className="flex w-full items-center gap-3 md:w-auto md:flex-1 md:pl-2">
          <Button type="button" variant="secondary" disabled={corner === null || draft.points.length <= 3} onClick={onDeleteCorner}>
            <Trash2 className="h-4 w-4" aria-hidden />
            {t("calloutMap.deleteCorner")}
          </Button>
          <span className="font-mono text-[13px] text-[var(--text-tertiary)]">{t("calloutMap.cornerCount", { count: draft.points.length, max: MAX_CORNERS })}</span>
        </div>
      ) : (
        <div className="flex w-full items-center gap-3 md:w-auto md:flex-1 md:pl-2">
          <label className="flex min-w-0 flex-1 items-center gap-3 text-[13px] text-[var(--text-secondary)] md:max-w-64">
            {t("calloutMap.size")}
            <input
              type="range"
              min={BRUSH_RANGE.min}
              max={BRUSH_RANGE.max}
              value={brush}
              onChange={(e) => onBrush(Number(e.target.value))}
              className="h-10 min-w-0 flex-1 cursor-pointer accent-[var(--accent)]"
            />
          </label>
          {tool === "brush" && (
            <div className="shrink-0 border-l border-[var(--border)] pl-3 [&>button]:min-h-11">
              <ToggleRow label={t("calloutMap.walls")} checked={walls} onChange={onWalls} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function IconButton({
  label,
  active,
  role,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  role?: "radio";
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role ? !!active : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-13 min-w-13 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border px-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] disabled:opacity-35",
        active
          ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--text-primary)]"
          : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
      )}
    >
      {children}
      {label}
    </button>
  );
}

const inputClass =
  "h-11 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none";

/** A choice of known names as chips, plus "Other" for a new one. */
function ChipField({ label, value, options, tone, onChange }: { label: string; value: string; options: string[]; tone: "ct" | "t"; onChange: (value: string) => void }) {
  const t = useT();
  const known = [...new Set([...options, ...(value ? [value] : [])])];
  const [own, setOwn] = useState(false);
  const chip = (on: boolean) =>
    cn(
      "min-h-9 rounded-lg border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] max-md:min-h-11",
      on
        ? tone === "ct"
          ? "border-[var(--ct-blue)] bg-[var(--ct-blue-muted)] text-[var(--text-primary)]"
          : "border-[var(--t-gold)] bg-[var(--t-gold-muted)] text-[var(--text-primary)]"
        : "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]"
    );
  return (
    <fieldset className="min-w-0">
      <legend className="label-overline mb-2 text-[var(--text-tertiary)]">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={!own && value === ""} onClick={() => (setOwn(false), onChange(""))} className={chip(!own && value === "")}>
          {t("calloutMap.none")}
        </button>
        {(own ? options : known).map((o) => (
          <button key={o} type="button" aria-pressed={!own && value === o} onClick={() => (setOwn(false), onChange(o))} className={chip(!own && value === o)}>
            {o}
          </button>
        ))}
        {own ? (
          <input
            autoFocus
            aria-label={`${label}: ${t("calloutMap.other")}`}
            className={cn(inputClass, "h-10 w-36 flex-1 text-sm")}
            placeholder={t("calloutMap.otherPlaceholder")}
            maxLength={40}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <button type="button" onClick={() => (setOwn(true), onChange(""))} className={chip(false)}>
            {t("calloutMap.other")}…
          </button>
        )}
      </div>
    </fieldset>
  );
}

interface EditorProps {
  draft: ZoneDraft;
  zones: Zone[];
  places: CalloutPlace[];
  options: CalloutOptions;
  busy: boolean;
  error: string;
  /** What to know about this shape (at most a couple of short lines). */
  hints: string[];
  onFields: (fields: Partial<ZoneFields>) => void;
  /** "new", "zone:<id>" or "place:<raw>". */
  onTarget: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
  /** Delete, back to shared, or back to the built-in name; null = nothing to undo. */
  onRemove: { label: string; run: () => void } | null;
}

/** Name, CT position and T lanes of the zone being painted. Only "Zapisz" stores anything. */
export function CalloutEditor({ draft, zones, places, options, busy, error, hints, onFields, onTarget, onSave, onCancel, onRemove }: EditorProps) {
  const t = useT();
  const id = useId();
  const name = useRef<HTMLInputElement>(null);
  const { fields, target } = draft;
  const [lanesOpen, setLanesOpen] = useState(false);
  const lanes = laneText([fields]);
  const value = target.kind === "zone" ? `zone:${target.zone.id}` : target.kind === "place" ? `place:${target.place.raw}` : "new";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
        // Brings the field and the message under it into view.
        if (!fields.name.trim()) name.current?.focus();
      }}
      className="space-y-4 p-3 sm:px-5 sm:py-4"
    >
      <div className="space-y-2">
        <ToolSelect aria-label={t("calloutMap.what")} value={value} onChange={(e) => onTarget(e.target.value)}>
          <option value="new">{target.kind === "proposal" ? `${t("calloutMap.suggested")}: ${target.proposal.name}` : t("calloutMap.newZone")}</option>
          {zones.length > 0 && (
            <optgroup label={t("calloutMap.zones")}>
              {[...zones]
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((z) => (
                  <option key={z.id} value={`zone:${z.id}`}>
                    {z.name}
                  </option>
                ))}
            </optgroup>
          )}
          {places.length > 0 && (
            <optgroup label={t("calloutMap.gameNames")}>
              {places.map((p) => (
                <option key={p.raw} value={`place:${p.raw}`}>
                  {p.short === p.human ? p.human : `${p.short} (${p.human})`}
                </option>
              ))}
            </optgroup>
          )}
        </ToolSelect>
        <div className="flex gap-2">
          <input
            ref={name}
            aria-label={t("calloutMap.name")}
            aria-invalid={!!error && !fields.name.trim()}
            aria-describedby={error ? `${id}-error` : undefined}
            // The known names come up while typing; without the browser's arrow, which would be a second list next to "Co malujesz".
            className={cn(inputClass, "font-display text-lg font-semibold [&::-webkit-calendar-picker-indicator]:!hidden aria-invalid:border-[var(--mistake)]")}
            placeholder={t("calloutMap.namePlaceholder")}
            maxLength={40}
            value={fields.name}
            autoComplete="off"
            list={`${id}-names`}
            onChange={(e) => onFields({ name: e.target.value })}
          />
          <datalist id={`${id}-names`}>
            {[...new Set([...zones.map((z) => z.name), ...places.map((p) => p.short)])].map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <Button type="submit" variant="cta" className="h-11 shrink-0" disabled={busy}>
            {busy ? t("calloutMap.saving") : t("calloutMap.save")}
          </Button>
        </div>
        {error && (
          <p id={`${id}-error`} role="alert" className="text-[13px] text-[var(--mistake)]">
            {error}
          </p>
        )}
        {hints.map((h) => (
          <p key={h} className="text-[13px] text-[var(--text-secondary)]">
            {h}
          </p>
        ))}
      </div>
      <ChipField label={t("calloutMap.ct")} tone="ct" value={fields.ctSpot} options={options.ctSpots} onChange={(ctSpot) => onFields({ ctSpot })} />
      <div className="space-y-3">
        <button
          type="button"
          aria-expanded={lanesOpen}
          onClick={() => setLanesOpen(!lanesOpen)}
          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 text-left text-sm text-[var(--text-secondary)] hover:border-[var(--border-hover)]"
        >
          <span className="min-w-0 truncate">
            {t("calloutMap.lanes")} <b className="ml-1 font-semibold text-[var(--t-gold)]">{lanes}</b>
          </span>
          <span aria-hidden className={cn("transition-transform", lanesOpen && "rotate-180")}>
            ▾
          </span>
        </button>
        {lanesOpen && (
          <>
            <ChipField label={t("calloutMap.onA")} tone="t" value={fields.laneA} options={options.laneA} onChange={(laneA) => onFields({ laneA })} />
            <ChipField label={t("calloutMap.onB")} tone="t" value={fields.laneB} options={options.laneB} onChange={(laneB) => onFields({ laneB })} />
          </>
        )}
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t("calloutMap.cancel")}
        </Button>
        {onRemove && (
          <Button type="button" variant="danger" disabled={busy} onClick={onRemove.run}>
            {onRemove.label}
          </Button>
        )}
      </div>
    </form>
  );
}
