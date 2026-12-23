"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Folder, Loader2 } from "lucide-react";
import { Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

/** One line while the user still has demos in their own folders: they become the team's rivals. */
export function OldFolders({ teamId, text }: { teamId: string; text: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function move() {
    setBusy(true);
    const res = await fetch(`/api/teams/${teamId}/folders/import`, { method: "POST" }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast({ title: t("common.error"), variant: "error" });
    const { demos, full } = (await res.json()) as { demos: number; full: boolean };
    toast({ title: t("teamRivals.moved", { n: demos }), ...(full ? { description: t("teamRivals.moveFull"), variant: "warning" } : { variant: "success" }) });
    router.refresh();
  }

  return (
    <div className="flex min-h-12 items-center gap-3 border-b border-[var(--border)] px-3 py-1 text-sm sm:px-5">
      <Folder className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden />
      <span className="min-w-0">{text}</span>
      <Button variant="secondary" size="sm" className="ml-auto" disabled={busy} onClick={() => void move()}>
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
        {t("teamRivals.move")}
      </Button>
    </div>
  );
}
