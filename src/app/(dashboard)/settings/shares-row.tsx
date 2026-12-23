"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Link2, Link2Off } from "lucide-react";
import { Badge, Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { sharePath } from "@/lib/sharing/share";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { DialogActions, SettingsDialog } from "./settings-dialog";
import { SettingsRow } from "./settings-row";
import { useCopyLink } from "./use-copy-link";

export interface ShareRow {
  id: string;
  token: string;
  kind: string;
  map: string;
  round: number | null;
  views: number;
  createdAt: string;
}

/** Live public links (the newest 100 of `count`), with copy and turn off (S16). */
export function SharesRow({ shares, count }: { shares: ShareRow[]; count: number }) {
  const t = useT();
  const toast = useToast();
  const copyLink = useCopyLink();
  const router = useRouter();
  const [confirming, setConfirming] = useState<ShareRow | null>(null);
  const [busy, setBusy] = useState(false);

  async function revoke({ id }: ShareRow) {
    setBusy(true);
    try {
      const res = await fetch(`/api/shares/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(String(res.status));
      setConfirming(null);
      router.refresh();
      toast({ title: t("shares.revoked"), variant: "success" });
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  function label(s: ShareRow) {
    const map = mapDisplayName(s.map);
    if (s.kind === "moment") return t("shares.moment", { map, round: s.round ?? 1 });
    if (s.kind === "clip") return t("shares.clip", { map, round: s.round ?? 1 });
    return t("shares.report", { map });
  }

  return (
    <>
      <SettingsRow
        icon={<Link2 className="h-[18px] w-[18px]" />}
        title={t("shares.title")}
        action={<Badge className="pointer-events-none font-mono tabular-nums">{count}</Badge>}
        panel={
          shares.length === 0 ? (
            <p className="text-[13px] text-[var(--text-tertiary)]">{t("shares.empty")}</p>
          ) : (
            <ul className="max-h-80 divide-y divide-[var(--border)] overflow-y-auto">
              {shares.map((s) => (
                <li key={s.id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={sharePath(s.token)}
                      target="_blank"
                      className="block truncate text-sm font-medium text-[var(--text-primary)] hover:underline"
                    >
                      {label(s)}
                    </Link>
                    <p className="font-mono text-xs text-[var(--text-tertiary)]">
                      {t("shares.views", { n: s.views })} · {formatDate(s.createdAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`${t("shares.copy")}: ${label(s)}`}
                    title={t("shares.copy")}
                    onClick={() => copyLink(sharePath(s.token), t("share.shareSheetTitle"))}
                  >
                    <Copy className="h-4 w-4" aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`${t("shares.revoke")}: ${label(s)}`}
                    title={t("shares.revoke")}
                    onClick={() => setConfirming(s)}
                  >
                    <Link2Off className="h-4 w-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      />
      <SettingsDialog
        open={confirming !== null}
        onClose={() => !busy && setConfirming(null)}
        title={t("settings.revokeTitle")}
        body={t("settings.revokeBody", { link: confirming ? label(confirming) : "" })}
      >
        <DialogActions>
          <Button variant="secondary" size="sm" onClick={() => setConfirming(null)} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button variant="danger" size="sm" onClick={() => confirming && revoke(confirming)} disabled={busy}>
            {t("shares.revoke")}
          </Button>
        </DialogActions>
      </SettingsDialog>
    </>
  );
}
