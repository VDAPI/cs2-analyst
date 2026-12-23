"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, EyeOff, Lock, Trash2, Users } from "lucide-react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { clockAt, fmtClock } from "@/lib/replay/clock";
import type { ReplayNote } from "@/lib/replay/notes";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { useNotesApi, type Sketch } from "./notes-store";

const focusRing = "focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none";

function Row({
  id,
  clock,
  round,
  current,
  disabled,
  onOpen,
  children,
  side,
  below,
}: {
  id?: string;
  clock: string;
  round: number;
  current: boolean;
  disabled?: boolean;
  onOpen: () => void;
  children: ReactNode;
  side?: ReactNode;
  below?: ReactNode;
}) {
  return (
    <li
      data-note={id}
      aria-current={current || undefined}
      className={cn(
        "border-t border-[var(--divider)] transition-colors",
        current ? "bg-[var(--accent-2-muted)] shadow-[inset_3px_0_0_var(--accent-2)]" : !disabled && "hover:bg-[var(--surface-2)]"
      )}
    >
      <div className="flex items-start">
        <button type="button" onClick={onOpen} disabled={disabled} className={cn("flex min-h-12 min-w-0 flex-1 gap-3 py-2.5 pl-3 pr-1 text-left", focusRing)}>
          <span className="w-10 shrink-0 font-mono text-xs leading-5 text-[var(--text-tertiary)]">
            <span className="block text-sm font-semibold text-[var(--text-primary)]">{clock}</span>R{round}
          </span>
          <span className="min-w-0 flex-1 text-sm leading-5">{children}</span>
        </button>
        {side}
      </div>
      {below}
    </li>
  );
}

/** Trash that asks once more in place. */
function RemoveButton({ onRemove }: { onRemove: () => void }) {
  const t = useT();
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const timer = setTimeout(() => setAsking(false), 3000);
    return () => clearTimeout(timer);
  }, [asking]);
  return (
    <button
      type="button"
      onClick={() => (asking ? onRemove() : setAsking(true))}
      aria-label={t(asking ? "replay2d.draw.removeSure" : "replay2d.draw.remove")}
      title={t("replay2d.draw.remove")}
      className={cn(
        "m-1 flex h-10 min-w-10 shrink-0 items-center justify-center rounded-lg text-xs font-semibold transition-colors",
        focusRing,
        asking ? "bg-[var(--mistake-muted)] px-2.5 text-[var(--mistake)]" : "text-[var(--text-tertiary)] hover:bg-[var(--surface-3)] hover:text-[var(--mistake)]"
      )}
    >
      {asking ? t("replay2d.draw.removeSure") : <Trash2 className="h-4 w-4" aria-hidden />}
    </button>
  );
}

/** "Dog, povergo +2" */
function shortNames(names: string[], fallback: string): string {
  const shown = names.slice(0, 3).map((n) => n || fallback);
  return names.length > 3 ? `${shown.join(", ")} +${names.length - 3}` : shown.join(", ");
}

export function NoteRow({ note, current, disabled }: { note: ReplayNote; current: boolean; disabled: boolean }) {
  const t = useT();
  const toast = useToast();
  const store = useNotesApi();
  const inTeam = store.getState().forTeam;
  const mine = store.getState().viewerId === note.author.id;

  const run = async (work: Promise<boolean>, done: string) => {
    const ok = await work;
    toast(ok ? { title: done, variant: "success", duration: 2500 } : { title: t("replay2d.draw.failed"), variant: "error" });
  };

  const { unseenBy } = note;
  /** A coach's check = the whole team watched it; a player's = they did. */
  const watched = !note.shared ? null : unseenBy ? (unseenBy.length === 0 ? t("replay2d.draw.allSeen") : null) : mine ? null : t("replay2d.draw.seen");
  return (
    <Row
      id={note.id}
      clock={fmtClock(note.clock)}
      round={note.roundNumber}
      current={current}
      disabled={disabled}
      onOpen={() => store.getState().open(note)}
      side={
        current && note.canDelete ? (
          <RemoveButton onRemove={() => void run(store.getState().remove(note.id), t("replay2d.draw.removed"))} />
        ) : !note.seen ? (
          <span className="mr-3 mt-3 flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[var(--accent-2)]">
            <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--accent-2)]" />
            {t("replay2d.draw.isNew")}
          </span>
        ) : watched ? (
          <span role="img" aria-label={watched} title={watched} className="mr-3 mt-3 shrink-0 text-[var(--good)]">
            <Check className="h-4 w-4" aria-hidden />
          </span>
        ) : null
      }
      below={
        current && inTeam && !note.shared ? (
          <button
            type="button"
            onClick={() => void run(store.getState().share(note.id), t("replay2d.draw.shared"))}
            className={cn("mb-2 ml-[52px] flex h-10 items-center gap-2 rounded-lg border border-[var(--border-hover)] px-3 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]", focusRing)}
          >
            <Users className="h-4 w-4" aria-hidden />
            {t("replay2d.draw.share")}
          </button>
        ) : null
      }
    >
      <span className={cn("block break-words", note.text ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
        {note.text || t("replay2d.draw.drawing")}
      </span>
      <span className="flex items-center gap-1.5 text-[13px] text-[var(--text-tertiary)]">
        {inTeam && !note.shared ? (
          <>
            <Lock className="h-3 w-3 shrink-0" aria-hidden />
            {t("replay2d.draw.onlyYou")}
          </>
        ) : (
          inTeam && <span className="truncate">{note.author.name || t("replay2d.draw.member")}</span>
        )}
      </span>
      {unseenBy && unseenBy.length > 0 && (
        <span
          className="flex items-start gap-1.5 text-[13px] text-[var(--text-tertiary)]"
          title={unseenBy.map((n) => n || t("replay2d.draw.member")).join(", ")}
        >
          <EyeOff className="mt-1 h-3 w-3 shrink-0" aria-hidden />
          <span className="min-w-0 break-words">{t("replay2d.draw.unseenBy", { names: shortNames(unseenBy, t("replay2d.draw.member")) })}</span>
        </span>
      )}
    </Row>
  );
}

/** The unsaved sketch, in its place on the list. */
export function SketchRow({ sketch }: { sketch: Sketch }) {
  const t = useT();
  const store = useNotesApi();
  const clock = useReplayPlayer((s) => (s.round?.number === sketch.round ? clockAt(s.round, sketch.tick) : null));
  const [known, setKnown] = useState(clock);
  if (clock && clock !== known) setKnown(clock);
  return (
    <Row
      clock={clock ?? known ?? "–:––"}
      round={sketch.round}
      current
      onOpen={() => store.getState().startDrawing()}
      side={<RemoveButton onRemove={() => store.getState().dropSketch()} />}
    >
      {sketch.text && <span className="block break-words text-[var(--text-primary)]">{sketch.text}</span>}
      <span className="text-[13px] text-[var(--accent-2)]">{t("replay2d.draw.sketch")}</span>
    </Row>
  );
}
