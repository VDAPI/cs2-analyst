"use client";

import { useState } from "react";
import { Input, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { SquadDialog } from "./squad-dialog";

/**
 * Inviting with one tap: a phone opens its own share sheet, a computer copies
 * the link. `who` puts a player of the roster into the link, so joining also
 * settles who they are in demos. `fallback` must be rendered: browsers allow
 * neither on a plain http address, the link is then shown for copying by hand.
 */
export function useInvite(code: string | null, team: string) {
  const t = useT();
  const toast = useToast();
  const [manual, setManual] = useState<string | null>(null);

  async function invite(who?: { steamId: string; name: string }) {
    if (!code) return;
    const url = `${window.location.origin}/team/join/${code}${who ? `?gracz=${who.steamId}` : ""}`;
    if (window.matchMedia("(pointer: coarse)").matches && "share" in navigator) {
      try {
        await navigator.share({ text: t("teamSquad.inviteText", { team }), url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: who ? t("teamSquad.copiedFor", { name: who.name }) : t("teamSquad.copied"), variant: "success" });
    } catch {
      setManual(url);
    }
  }

  const fallback = manual && (
    <SquadDialog title={t("teamSquad.copyByHand")} onClose={() => setManual(null)}>
      <Input readOnly autoFocus value={manual} aria-label={t("teamSquad.copyByHand")} className="font-mono" onFocus={(e) => e.currentTarget.select()} />
    </SquadDialog>
  );
  return { invite: code ? invite : null, fallback };
}
