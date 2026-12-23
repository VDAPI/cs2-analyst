"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Archive, BarChart3, EllipsisVertical, FileX, Play, Trash2, Users } from "lucide-react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MatchRow } from "@/lib/library";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";

const ITEM =
  "flex min-h-11 cursor-pointer select-none items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-[var(--text-secondary)] outline-none data-[disabled]:cursor-default data-[highlighted]:bg-[var(--surface-4)] data-[highlighted]:text-[var(--text-primary)] md:min-h-[38px]";
const ICON = "h-4 w-4 shrink-0";

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(0)} MB` : `${Math.ceil(bytes / 1024)} KB`;

/** ⋮ of one match: the rest of what the row knows, and what can be done with its demo and analysis. */
export function RowMenu({ row, keptLimit }: { row: MatchRow; keptLimit: string }) {
  const router = useRouter();
  const t = useT();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const match = `${mapDisplayName(row.map)} ${row.score.join(":")}`;
  const kept = row.demo === "kept";
  const hasDemo = row.demo !== "deleted";

  const call = async (init: RequestInit, done?: string) => {
    setSending(true);
    const status = await fetch(`/api/uploads/${row.uploadId}`, init).then((r) => r.status, () => 0);
    setSending(false);
    if (status >= 200 && status < 300) {
      if (done) toast({ title: done, variant: "success" });
    } else {
      toast({ title: status === 403 ? t("matchList.keepLimit", { n: keptLimit }) : t("matchList.failed"), variant: "error" });
    }
    startRefresh(() => router.refresh());
  };
  const patch = (body: object, done?: string) =>
    void call({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, done);

  const deleteDemo = (body: object) => {
    if (window.confirm(t("matchList.confirmDeleteDemo", { match }))) patch(body);
  };
  const deleteAnalysis = () => {
    if (window.confirm(t("matchList.confirmDeleteAnalysis", { match }))) void call({ method: "DELETE" });
  };

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        disabled={sending || refreshing}
        aria-label={t("matchList.more", { match })}
        className="relative z-[1] flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] outline-none hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] disabled:opacity-40 data-[state=open]:bg-[var(--surface-3)] data-[state=open]:text-[var(--text-primary)]"
      >
        <EllipsisVertical className="h-5 w-5" aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="z-50 w-[270px] rounded-xl border border-[var(--border-hover)] bg-[var(--surface-3)] p-1.5 shadow-[var(--shadow-lg)]"
        >
          <Menu.Label asChild>
            <dl className="mb-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-b border-[var(--border)] px-2.5 pb-2.5 pt-1.5 text-xs [&_dd]:truncate [&_dd]:text-right [&_dd]:text-[var(--text-primary)] [&_dt]:text-[var(--text-tertiary)]">
              {row.mvp && (
                <>
                  <dt>{t("matchList.mvp")}</dt>
                  <dd>
                    {row.mvp.name}
                    <span className="ml-1.5 font-mono tabular-nums">{row.mvp.rating.toFixed(2)}</span>
                  </dd>
                </>
              )}
              {row.ace && (
                <>
                  <dt>{row.ace.own ? t("matchList.yourAce") : t("matchList.ace", { name: row.ace.name })}</dt>
                  <dd className="font-mono tabular-nums">{t("matchList.round", { n: row.ace.round })}</dd>
                </>
              )}
              <dt>{t("matchList.players")}</dt>
              <dd className="font-mono tabular-nums">{row.players}</dd>
              {!row.replayStored && <dt className="col-span-2 !text-[var(--warning)] md:hidden">{t("matchList.noReplay")}</dt>}
            </dl>
          </Menu.Label>

          <Menu.Item asChild className={cn(ITEM, "md:hidden")}>
            <Link href={`/replay/${row.matchId}`}>
              <Play className={cn(ICON, "text-[var(--accent-hover)]")} aria-hidden /> {t("matchList.replay")}
            </Link>
          </Menu.Item>
          <Menu.Item asChild className={ITEM}>
            <Link href={`/matches/${row.matchId}`}>
              <BarChart3 className={ICON} aria-hidden /> {t("matchList.stats")}
            </Link>
          </Menu.Item>
          <Menu.Item className={ITEM} onSelect={() => patch({ kind: "TEAM" }, t("matchList.moved"))}>
            <Users className={ICON} aria-hidden /> {t("matchList.moveToTeam")}
          </Menu.Item>

          {hasDemo ? (
            <Menu.CheckboxItem
              checked={kept}
              className={ITEM}
              // Off deletes the file at once when the replay is safely stored, so it asks first.
              onCheckedChange={(on) => (on || !row.replayStored ? patch({ keepDemo: on }) : deleteDemo({ keepDemo: false }))}
            >
              <Archive className={ICON} aria-hidden /> {t("matchList.keepDemo")}
              {row.fileSize > 0 && (
                <span className="ml-auto font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{formatSize(row.fileSize)}</span>
              )}
              <span
                aria-hidden
                className={cn(
                  "relative h-[18px] w-8 shrink-0 rounded-full transition-colors after:absolute after:top-[3px] after:h-3 after:w-3 after:rounded-full after:transition-[left]",
                  row.fileSize > 0 ? "" : "ml-auto",
                  kept
                    ? "bg-[var(--accent)] after:left-[17px] after:bg-[var(--on-accent)]"
                    : "bg-[var(--surface-4)] shadow-[inset_0_0_0_1px_var(--border-hover)] after:left-[3px] after:bg-[var(--text-secondary)]"
                )}
              />
            </Menu.CheckboxItem>
          ) : (
            <Menu.Item disabled className={cn(ITEM, "text-[var(--text-tertiary)]")}>
              <Archive className={ICON} aria-hidden /> {t("matchList.demoDeleted")}
            </Menu.Item>
          )}
          {hasDemo && row.replayStored && (
            <Menu.Item className={ITEM} onSelect={() => deleteDemo({ deleteDemo: true })}>
              <FileX className={ICON} aria-hidden /> {t("matchList.deleteDemo")}
            </Menu.Item>
          )}

          <Menu.Separator className="my-1 h-px bg-[var(--border)]" />
          <Menu.Item
            className={cn(ITEM, "text-[var(--mistake)] data-[highlighted]:bg-[var(--mistake-muted)] data-[highlighted]:text-[var(--mistake)]")}
            onSelect={deleteAnalysis}
          >
            <Trash2 className={ICON} aria-hidden /> {t("matchList.deleteAnalysis")}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
