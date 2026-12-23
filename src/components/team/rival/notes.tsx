"use client";

import { useState } from "react";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

/** The team's free notes about a rival (any member edits them). */
export function RivalNotes({ url, initial }: { url: string; initial: string }) {
  const t = useT();
  const toast = useToast();
  const [notes, setNotes] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const res = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes }) }).catch(() => null);
    if (res?.ok) setSaved(notes);
    toast(res?.ok ? { title: t("common.saved"), variant: "success" } : { title: t("common.error"), variant: "error" });
    setBusy(false);
  }

  return (
    <div className="flex flex-col items-start gap-3 p-3 sm:px-5">
      <textarea
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        maxLength={4000}
        rows={5}
        placeholder={t("teamRival.notesPlaceholder")}
        aria-label={t("teamRival.notesTitle")}
        className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-base text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none sm:text-sm"
      />
      <Button variant="secondary" onClick={() => void save()} disabled={busy || notes === saved}>
        {busy ? t("common.saving") : t("common.save")}
      </Button>
    </div>
  );
}
