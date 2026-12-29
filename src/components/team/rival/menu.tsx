"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Copy, Link2, MoreHorizontal, Pencil, Printer, Trash2, X } from "lucide-react";
import { Button, Input, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { MAX_RIVAL_PLAYERS, TEAM_NAME_MAX, parseSteamIdList } from "@/lib/team/roster";

interface RivalMenuProps {
  teamId: string;
  rival: { id: string; name: string; players: Array<{ steamId: string; name: string | null }> };
  /** Owner and coach: name, players, delete. */
  canManage: boolean;
  /** Something to print: the open map has a sheet. */
  canPrint: boolean;
}

const item =
  "flex h-10 cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 text-sm outline-none data-[highlighted]:bg-[var(--surface-3)] pointer-coarse:h-11";

/** "⋯" of a rival: the things done once in a while. */
export function RivalMenu({ teamId, rival, canManage, canPrint }: RivalMenuProps) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);

  /** A public link to the map analysis, without signing in (/s/team/<token>). */
  async function share() {
    const res = await fetch("/api/team-analysis/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ steamIds: rival.players.map((p) => p.steamId).slice(0, 10), title: rival.name }),
    }).catch(() => null);
    if (!res?.ok) return toast({ title: t("common.error"), variant: "error" });
    const url = `${window.location.origin}/s/team/${((await res.json()) as { token: string }).token}`;
    const copied = await navigator.clipboard.writeText(url).then(() => true, () => false);
    toast({ title: copied ? t("teamRival.linkCopied") : url, variant: "success" });
  }

  /** This very sheet, for a teammate: opens after signing in. */
  async function copyLink() {
    const copied = await navigator.clipboard.writeText(window.location.href).then(() => true, () => false);
    toast({ title: copied ? t("teamRival.sheetCopied") : window.location.href, variant: "success" });
  }

  if (!canManage && !canPrint) return null;
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          aria-label={t("teamRival.more")}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-[var(--border)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={6} className="z-50 min-w-52 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] p-1 text-[var(--text-primary)] shadow-[var(--shadow-md)]">
            {canPrint && (
              // After the menu has closed: it must not be on the paper.
              <Menu.Item className={item} onSelect={() => setTimeout(() => window.print(), 100)}>
                <Printer className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
                {t("teamRival.print")}
              </Menu.Item>
            )}
            {canPrint && (
              <Menu.Item className={item} onSelect={() => void copyLink()}>
                <Copy className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
                {t("teamRival.sheetLink")}
              </Menu.Item>
            )}
            {canManage && (
              <>
                <Menu.Item className={item} onSelect={() => setOpen("edit")}>
                  <Pencil className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
                  {t("teamRival.edit")}
                </Menu.Item>
                {canPrint && rival.players.length >= 2 && (
                  <Menu.Item className={item} onSelect={() => void share()}>
                    <Link2 className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
                    {t("teamRival.share")}
                  </Menu.Item>
                )}
                <Menu.Item className={cn(item, "text-[var(--mistake)]")} onSelect={() => setOpen("delete")}>
                  <Trash2 className="h-4 w-4" aria-hidden />
                  {t("teamRival.delete")}
                </Menu.Item>
              </>
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      <Dialog.Root open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[60] bg-[var(--overlay)]" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed left-1/2 top-1/2 z-[61] flex max-h-[calc(100dvh-24px)] w-[min(480px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-y-auto rounded-lg border border-[var(--border-hover)] bg-[var(--surface-1)] shadow-[var(--shadow-lg)] focus:outline-none"
          >
            <header className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--border)] pl-5 pr-2">
              <Dialog.Title className="truncate font-display text-base font-semibold">
                {open === "delete" ? t("teamRival.deleteTitle", { name: rival.name }) : t("teamRival.edit")}
              </Dialog.Title>
              <Dialog.Close
                aria-label={t("teamRival.close")}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
              >
                <X className="h-4 w-4" aria-hidden />
              </Dialog.Close>
            </header>
            {open === "edit" && <EditRival teamId={teamId} rival={rival} onDone={() => setOpen(null)} />}
            {open === "delete" && <DeleteRival teamId={teamId} rivalId={rival.id} />}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

function EditRival({ teamId, rival, onDone }: Pick<RivalMenuProps, "teamId" | "rival"> & { onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(rival.name);
  const [players, setPlayers] = useState(rival.players);
  const [added, setAdded] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { ids, invalid } = parseSteamIdList(added);
    if (invalid.length > 0) {
      toast({ title: t("team.steamIdInvalidList", { ids: invalid.slice(0, 3).join(", ") }), variant: "error" });
      return;
    }
    const steamIds = [...new Set([...players.map((p) => p.steamId), ...ids])];
    if (steamIds.length > MAX_RIVAL_PLAYERS) {
      toast({ title: t("teamRival.tooManyPlayers", { n: MAX_RIVAL_PLAYERS }), variant: "error" });
      return;
    }
    // Only what changed: a rival added by its demos may have no players yet, and an empty list is not a valid change.
    const changed = steamIds.join() !== rival.players.map((p) => p.steamId).join();
    setBusy(true);
    const res = await fetch(`/api/teams/${teamId}/rivals/${rival.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), ...(changed ? { steamIds } : {}) }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      toast({ title: t("common.error"), variant: "error" });
      return;
    }
    toast({ title: t("common.saved"), variant: "success" });
    onDone();
    router.refresh();
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-4 p-5">
      <label className="grid gap-1.5 text-sm text-[var(--text-secondary)]">
        {t("teamRival.name")}
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={TEAM_NAME_MAX} required />
      </label>
      <div className="grid gap-1.5">
        <h3 className="text-sm text-[var(--text-secondary)]">{t("teamRival.playersTitle")}</h3>
        <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)] empty:hidden">
          {players.map((p) => (
            <li key={p.steamId} className="flex min-h-10 items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-sm">{p.name ?? "—"}</span>
              <span className="font-mono text-xs text-[var(--text-tertiary)]">{p.steamId}</span>
              <button
                type="button"
                // The last one stays: a rival without players has no analysis.
                disabled={players.length === 1}
                onClick={() => setPlayers(players.filter((x) => x !== p))}
                aria-label={t("teamRival.removePlayer", { name: p.name ?? p.steamId })}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-[var(--text-tertiary)] hover:text-[var(--mistake)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:invisible pointer-coarse:h-11 pointer-coarse:w-11"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <Input value={added} onChange={(e) => setAdded(e.target.value)} placeholder={t("teamRival.addPlayers")} aria-label={t("teamRival.addPlayers")} inputMode="numeric" className="font-mono" />
      </div>
      <Button type="submit" variant="primary" disabled={busy || !name.trim()} className="self-end">
        {busy ? t("common.saving") : t("common.save")}
      </Button>
    </form>
  );
}

function DeleteRival({ teamId, rivalId }: { teamId: string; rivalId: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    const res = await fetch(`/api/teams/${teamId}/rivals/${rivalId}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) {
      setBusy(false);
      toast({ title: t("common.error"), variant: "error" });
      return;
    }
    router.push(`/team/${teamId}/rivals`);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4 p-5">
      <p className="text-sm text-[var(--text-secondary)]">{t("teamRival.deleteBody")}</p>
      <div className="flex justify-end gap-2">
        <Dialog.Close asChild>
          <Button variant="secondary">{t("common.cancel")}</Button>
        </Dialog.Close>
        <Button variant="danger" onClick={() => void remove()} disabled={busy}>
          {t("teamRival.delete")}
        </Button>
      </div>
    </div>
  );
}
