"use client";

import { useState } from "react";
import Link from "next/link";
import { Copy, Link2, Link2Off } from "lucide-react";
import { Badge, Button, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { sharePath } from "@/lib/sharing/share";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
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

/** Every live public link, with copy and turn off (S16). */
export function SharesRow({ shares: initial }: { shares: ShareRow[] }) {
  const t = useT();
  const toast = useToast();
  const copyLink = useCopyLink();
  const [shares, setShares] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);

  async function revoke(id: string) {
    setBusy(id);
    try {
      const res = await fetch(`/api/shares/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(String(res.status));
      setShares((s) => s.filter((x) => x.id !== id));
      toast({ title: t("shares.revoked"), variant: "success" });
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(null);
    }
  }

  function label(s: ShareRow) {
    const map = mapDisplayName(s.map);
    if (s.kind === "moment") return t("shares.moment", { map, round: s.round ?? 1 });
    if (s.kind === "clip") return t("shares.clip", { map, round: s.round ?? 1 });
    return t("shares.report", { map });
  }

  return (
    <SettingsRow
      icon={<Link2 className="h-[18px] w-[18px]" />}
      title={t("shares.title")}
      action={<Badge className="pointer-events-none font-mono tabular-nums">{shares.length}</Badge>}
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
                  <p className="font-mono text-[11px] sm:text-xs text-[var(--text-tertiary)]">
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
                  className="text-[var(--mistake)] hover:text-[var(--mistake)]"
                  aria-label={`${t("shares.revoke")}: ${label(s)}`}
                  title={t("shares.revoke")}
                  disabled={busy === s.id}
                  onClick={() => revoke(s.id)}
                >
                  <Link2Off className="h-4 w-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )
      }
    />
  );
}
