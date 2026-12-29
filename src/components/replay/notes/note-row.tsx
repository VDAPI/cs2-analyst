"use client";

import type { ReactNode } from "react";
import { Check, EyeOff, Lock, Pencil, Trash2, Undo2, Users } from "lucide-react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { fmtClock } from "@/lib/replay/clock";
import type { ReplayNote } from "@/lib/replay/notes";
import { cn } from "@/lib/utils/cn";
import { useNotesApi, type Sketch } from "./notes-store";
import { useAskTwice } from "./use-ask-twice";
import { preloadDrawTools, usePencil } from "./use-pencil";

const focusRing = "focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none";

function Row({
  id,
  clock,
  round,
  current,
  onOpen,
  children,
  side,
  below,
}: {
  id?: string;
  clock: string;
  round: number;
  current: boolean;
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
        "relative border-t border-[var(--divider)] transition-colors",
        current ? "bg-[var(--surface-3)] shadow-[inset_3px_0_0_var(--accent-2)]" : "hover:bg-[var(--surface-2)]"
      )}
    >
      <div className="flex items-start">
        <button type="button" onClick={onOpen} className={cn("min-w-0 flex-1 pl-16 pt-2.5 text-left", below ? "pr-3" : "min-h-[60px] pb-2.5 pr-1", focusRing)}>
          <span className="absolute left-3 top-2.5 font-mono text-xs leading-5 text-[var(--text-tertiary)]">
            <span className="block text-sm font-semibold text-[var(--text-primary)]">{clock}</span>R{round}
          </span>
          <span className="block text-sm leading-5">{children}</span>
        </button>
        {side}
      </div>
      {below}
    </li>
  );
}

/** Asks once more in place. `change` = only what was changed goes, the saved note stays. */
function RemoveButton({ onRemove, change = false }: { onRemove: () => void; change?: boolean }) {
  const t = useT();
  const label = t(change ? "replay2d.draw.dropChange" : "replay2d.draw.remove");
  const Icon = change ? Undo2 : Trash2;
  const { asking, press } = useAskTwice(onRemove);
  return (
    <button
      type="button"
      onClick={press}
      aria-label={asking ? t("replay2d.draw.removeSure") : label}
      title={label}
      className={cn(
        "mr-1 flex h-10 min-w-10 pointer-coarse:h-11 pointer-coarse:min-w-11 shrink-0 items-center justify-center rounded-lg text-xs font-semibold transition-colors",
        focusRing,
        asking ? "bg-[var(--mistake-muted)] px-2.5 text-[var(--mistake)]" : "text-[var(--text-tertiary)] hover:bg-[var(--surface-4)] hover:text-[var(--mistake)]"
      )}
    >
      {asking ? t("replay2d.draw.removeSure") : <Icon className="h-4 w-4" aria-hidden />}
    </button>
  );
}

function EditButton({ note }: { note: ReplayNote }) {
  const t = useT();
  const store = useNotesApi();
  const pencil = usePencil();
  return (
    <button
      type="button"
      onClick={() => pencil(() => store.getState().editNote(note))}
      onPointerEnter={preloadDrawTools}
      aria-label={t("replay2d.draw.edit")}
      title={t("replay2d.draw.edit")}
      className={cn(
        "flex h-10 w-10 pointer-coarse:h-11 pointer-coarse:w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)]",
        focusRing
      )}
    >
      <Pencil className="h-4 w-4" aria-hidden />
    </button>
  );
}

/** "Dog, povergo +2" */
function shortNames(names: string[], fallback: string): string {
  const shown = names.slice(0, 3).map((n) => n || fallback);
  return names.length > 3 ? `${shown.join(", ")} +${names.length - 3}` : shown.join(", ");
}

export function NoteRow({ note, current }: { note: ReplayNote; current: boolean }) {
  const t = useT();
  const toast = useToast();
  const store = useNotesApi();
  const { forTeam: inTeam, canWrite, viewerId } = store.getState();
  const mine = viewerId === note.author.id;

  /** The list shows what worked; only a failure needs words. */
  const run = async (work: Promise<boolean>) => {
    if (!(await work)) toast({ title: t("replay2d.draw.failed"), variant: "error" });
  };

  const { unseenBy } = note;
  /** A coach's check = the whole team watched it; a player's = they did. */
  const watched = !note.shared || !note.seen ? null : unseenBy ? (unseenBy.length === 0 ? t("replay2d.draw.allSeen") : null) : mine ? null : t("replay2d.draw.seen");
  const metaText = "text-[13px] leading-5 text-[var(--text-tertiary)]";
  const author = (
    <>
      {inTeam && !note.shared ? (
        <>
          <Lock className="h-3 w-3 shrink-0" aria-hidden />
          {t("replay2d.draw.onlyYou")}
        </>
      ) : (
        inTeam && <span className="min-w-8 shrink-0 max-w-[45%] truncate">{note.author.name || t("replay2d.draw.member")}</span>
      )}
      {!note.seen && (
        <span className="flex shrink-0 items-center gap-1 font-semibold text-[var(--accent-2)]">
          <span aria-hidden className="ml-1 h-1.5 w-1.5 rounded-full bg-[var(--accent-2)]" />
          {t("replay2d.draw.isNew")}
        </span>
      )}
    </>
  );
  const unseen = unseenBy && unseenBy.length > 0 && (
    <span className="flex min-w-0 gap-1" title={unseenBy.map((n) => n || t("replay2d.draw.member")).join(", ")}>
      <EyeOff className="mt-1 h-3 w-3 shrink-0" aria-hidden />
      {/* The open note shows every name, the others one line. */}
      <span className={cn("min-w-0", current ? "break-words" : "truncate")}>{t("replay2d.draw.unseenBy", { names: shortNames(unseenBy, t("replay2d.draw.member")) })}</span>
    </span>
  );
  return (
    <Row
      id={note.id}
      clock={fmtClock(note.clock)}
      round={note.roundNumber}
      current={current}
      onOpen={() => store.getState().open(note)}
      side={
        !current && watched ? (
          <span role="img" aria-label={watched} title={watched} className="mr-3 mt-3 shrink-0 text-[var(--good)]">
            <Check className="h-4 w-4" aria-hidden />
          </span>
        ) : null
      }
      below={
        current ? (
          // The buttons stand with the author, so the sentence has the whole width.
          <>
            <div className="flex items-center pl-16">
              <div className={cn("flex min-h-8 min-w-0 flex-1 items-center gap-x-1.5 pr-2", metaText)}>{author}</div>
              {note.canDelete && (
                <>
                  {mine && canWrite && <EditButton note={note} />}
                  <RemoveButton onRemove={() => void run(store.getState().remove(note.id))} />
                </>
              )}
            </div>
            {unseen && <div className={cn("-mt-1 pb-2.5 pl-16 pr-3", metaText)}>{unseen}</div>}
            {inTeam && !note.shared && (
              <button
                type="button"
                onClick={() => void run(store.getState().share(note.id))}
                className={cn("mb-2 ml-16 flex h-10 pointer-coarse:h-11 items-center gap-2 rounded-lg border border-[var(--border-hover)] px-3 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]", focusRing)}
              >
                <Users className="h-4 w-4" aria-hidden />
                {t("replay2d.draw.share")}
              </button>
            )}
          </>
        ) : null
      }
    >
      <span className={cn("block break-words", note.text ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
        {note.text || t("replay2d.draw.drawing")}
      </span>
      {!current && (
        <span className={cn("flex items-center gap-x-1.5", metaText)}>
          {author}
          {unseen}
        </span>
      )}
    </Row>
  );
}

/** An unsaved sketch, in its place on the list. */
export function SketchRow({ sketch, current }: { sketch: Sketch; current: boolean }) {
  const t = useT();
  const store = useNotesApi();
  const pencil = usePencil();
  return (
    <Row
      id={sketch.id}
      clock={sketch.clock}
      round={sketch.round}
      current={current}
      onOpen={() => pencil(() => store.getState().openDraft(sketch.id))}
      side={<RemoveButton change={sketch.noteId !== null} onRemove={() => store.getState().dropSketch(sketch.id)} />}
    >
      {sketch.text && <span className="block break-words text-[var(--text-primary)]">{sketch.text}</span>}
      <span className="text-[13px] text-[var(--accent-2)]">{t(sketch.noteId ? "replay2d.draw.unsaved" : "replay2d.draw.sketch")}</span>
    </Row>
  );
}
