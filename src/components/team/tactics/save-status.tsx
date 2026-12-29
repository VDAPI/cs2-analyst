"use client";

import { Check, Loader2, RotateCw } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { SaveState } from "./board-saver";

/** "Zapisano" / "Zapisuję…" / a failed save that can be tried again. "Zapisano" is only an icon below a wide desktop: the title needs the room. */
export function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const t = useT();
  if (state === "conflict" || state === "gone") return <span className="px-1 text-sm text-[var(--warning)]">{t("teamTactics.notSaved")}</span>;
  if (state === "error")
    return (
      <button type="button" onClick={onRetry} className="flex min-h-9 items-center gap-1.5 rounded px-1 text-sm text-[var(--warning)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11">
        <RotateCw className="h-4 w-4" aria-hidden />
        {t("teamTactics.notSaved")}
      </button>
    );
  return (
    <span role="status" title={t(state === "saved" ? "teamTactics.saved" : "teamTactics.saving")} className="flex min-w-6 items-center gap-1.5 px-1 text-sm text-[var(--text-tertiary)]">
      {state === "saved" ? <Check className="h-4 w-4" aria-hidden /> : <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      <span className="max-2xl:sr-only">{t(state === "saved" ? "teamTactics.saved" : "teamTactics.saving")}</span>
    </span>
  );
}

/** Somebody else saved a newer version, or removed the board: nothing is lost until the viewer picks. */
export function ConflictBar({ gone, busy, onTheirs, onCopy }: { gone: boolean; busy: boolean; onTheirs: () => void; onCopy: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--border)] bg-[var(--warning-muted)] px-3 py-2 text-sm">
      <span className="min-w-0 flex-1 basis-52">{t(gone ? "teamTactics.gone" : "teamTactics.conflict")}</span>
      <span className="flex flex-wrap gap-2">
        {!gone && (
          <Button variant="secondary" size="sm" className="pointer-coarse:h-11" onClick={onTheirs}>
            {t("teamTactics.takeTheirs")}
          </Button>
        )}
        <Button size="sm" className="pointer-coarse:h-11" onClick={onCopy} disabled={busy}>
          {t("teamTactics.saveCopy")}
        </Button>
      </span>
    </div>
  );
}
