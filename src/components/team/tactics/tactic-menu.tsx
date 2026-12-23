"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button, Input, useToast } from "@/components/ui";
import { BOARD_NAME_MAX } from "@/lib/team/board";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { Dialog } from "./dialog";
import { useCreateBoard } from "./use-create-board";

export const MENU_ITEM =
  "flex min-h-10 cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-40 data-[highlighted]:bg-[var(--surface-3)] pointer-coarse:min-h-11 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&_svg]:text-[var(--text-secondary)]";
export const MENU_CONTENT = "z-50 min-w-52 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] p-1 text-[var(--text-primary)] shadow-[var(--shadow-md)]";

/** "⋯" on a tactic in the list. Everyone may copy; renaming and deleting is for its author, the coach and the owner. */
export function TacticMenu({ teamId, board, canEdit, canCopy }: { teamId: string; board: { id: string; name: string }; canEdit: boolean; /** False at the plan's limit of tactics. */ canCopy: boolean }) {
  const t = useT();
  const { create } = useCreateBoard(teamId);
  const [open, setOpen] = useState<"rename" | "delete" | null>(null);
  return (
    <>
      <Menu.Root modal={false}>
        <Menu.Trigger
          aria-label={`${t("teamTactics.more")}: ${board.name}`}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content align="end" sideOffset={4} collisionPadding={12} className={MENU_CONTENT}>
            <Menu.Item className={MENU_ITEM} disabled={!canCopy} onSelect={() => void create({ copyOf: board.id }, false)}>
              <Copy aria-hidden />
              {t("teamTactics.duplicate")}
            </Menu.Item>
            {canEdit && (
              <>
                <Menu.Item className={MENU_ITEM} onSelect={() => setOpen("rename")}>
                  <Pencil aria-hidden />
                  {t("teamTactics.rename")}
                </Menu.Item>
                <Menu.Item className={cn(MENU_ITEM, "text-[var(--mistake)] [&_svg]:text-[var(--mistake)]")} onSelect={() => setOpen("delete")}>
                  <Trash2 aria-hidden />
                  {t("teamTactics.delete")}
                </Menu.Item>
              </>
            )}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {open === "rename" && <Rename teamId={teamId} board={board} onClose={() => setOpen(null)} />}
      {open === "delete" && <DeleteTactic teamId={teamId} board={board} onClose={() => setOpen(null)} />}
    </>
  );
}

function Rename({ teamId, board, onClose }: { teamId: string; board: { id: string; name: string }; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(board.name);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch(`/api/teams/${teamId}/boards/${board.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim() }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast({ title: t("common.error"), variant: "error" });
    onClose();
    router.refresh();
  }

  return (
    <Dialog title={t("teamTactics.rename")} onClose={onClose}>
      <form onSubmit={save} className="flex gap-2 p-4 sm:p-5">
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={BOARD_NAME_MAX} aria-label={t("teamTactics.name")} required autoFocus />
        <Button type="submit" disabled={busy || !name.trim()}>
          {t("common.save")}
        </Button>
      </form>
    </Dialog>
  );
}

/** `onDelete` runs once the board is gone (the editor stops saving and leaves). */
export function DeleteTactic({ teamId, board, onClose, onDelete }: { teamId: string; board: { id: string; name: string }; onClose: () => void; onDelete?: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    const res = await fetch(`/api/teams/${teamId}/boards/${board.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok && res?.status !== 404) {
      setBusy(false);
      return toast({ title: t("common.error"), variant: "error" });
    }
    if (onDelete) return onDelete();
    onClose();
    router.refresh();
  }

  return (
    <Dialog title={t("teamTactics.deleteTitle", { name: board.name })} onClose={onClose}>
      <div className="flex justify-end gap-2 p-4 sm:p-5">
        <Button variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button variant="danger" onClick={() => void remove()} disabled={busy}>
          {t("teamTactics.delete")}
        </Button>
      </div>
    </Dialog>
  );
}
