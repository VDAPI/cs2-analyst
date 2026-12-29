"use client";

import { useState } from "react";
import { Globe, Link2 } from "lucide-react";
import { createShareLink, shareOrCopy } from "@/components/share/share-button";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { clockAt } from "@/lib/replay/clock";
import { momentReplayPath } from "@/lib/sharing/share";
import { playhead, useReplayPlayer } from "@/stores/replay-player";
import { MenuItem } from "./menu";
import { useReplayScreen } from "./replay-context";

/** Links to the moment on screen: for people with access, and a public one. */
export function LinkItems({ onDone }: { onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const { matchId, viewer } = useReplayScreen();
  const round = useReplayPlayer((s) => s.round);
  const clock = useReplayPlayer((s) => (s.round ? clockAt(s.round, s.tick) : ""));
  const [busy, setBusy] = useState(false);
  if (!round) return null;

  async function hand(url: string) {
    const ok = await shareOrCopy(url, t("share.shareSheetTitle"));
    if (ok !== "sheet") toast(ok ? { title: t("share.copied"), variant: "success" } : { title: t("share.copyFailed", { url }), variant: "info", duration: 15000 });
    onDone();
  }
  const moment = () => ({ round: round.number, tick: Math.round(playhead()), player: useReplayPlayer.getState().selected });

  async function publicLink() {
    setBusy(true);
    try {
      const { player, ...at } = moment();
      await hand(await createShareLink({ kind: "moment", matchId, steamId: player, ...at }));
    } catch {
      toast({ title: t("share.failed"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="px-2.5 pb-1 pt-1.5 font-mono text-[13px] text-[var(--text-tertiary)]">
        R{round.number} · {clock}
      </p>
      <MenuItem icon={<Link2 className="h-[18px] w-[18px]" aria-hidden />} onClick={() => void hand(new URL(momentReplayPath(matchId, moment()), location.origin).toString())}>
        {t(viewer.team ? "replay2d.player.linkTeam" : "replay2d.player.linkMine")}
      </MenuItem>
      {viewer.isUploader && (
        <MenuItem icon={<Globe className="h-[18px] w-[18px]" aria-hidden />} hint={t("replay2d.player.linkPublicHint")} disabled={busy} onClick={() => void publicLink()}>
          {t("replay2d.player.linkPublic")}
        </MenuItem>
      )}
    </>
  );
}
