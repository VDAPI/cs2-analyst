"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ArrowRightLeft, Link2, LogOut, MoreHorizontal, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Input, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { TEAM_NAME_MAX, TEAM_TAG_MAX } from "@/lib/team/roster";
import { cn } from "@/lib/utils/cn";
import { DialogActions, SquadDialog } from "./squad-dialog";
import { useTeamCall } from "./use-team-call";

type DialogName = "rename" | "link" | "transfer" | "leave" | "delete";

interface SquadMenuProps {
  team: { id: string; name: string; tag: string | null };
  meId: string;
  isOwner: boolean;
  /** The viewer's subscription covers the team. */
  pays: boolean;
  /** Everyone else, the likeliest next owner first. */
  others: Array<{ id: string; name: string }>;
  /** Copies the team's invite link; null when it has its own button or the viewer may not invite. */
  invite: (() => Promise<void>) | null;
}

const item =
  "flex h-10 cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 text-sm outline-none data-[highlighted]:bg-[var(--surface-3)] pointer-coarse:h-11";

/** "⋯" of the roster: what a team does once in a while, each with its own dialog. */
export function SquadMenu(props: SquadMenuProps) {
  const { isOwner, others, invite } = props;
  const t = useT();
  const [open, setOpen] = useState<DialogName | null>(null);
  const icon = "h-4 w-4 text-[var(--text-secondary)]";
  const entry = (name: DialogName, Icon: typeof Pencil, label: string, danger = false) => (
    <Menu.Item className={cn(item, danger && "text-[var(--mistake)]")} onSelect={() => setOpen(name)}>
      <Icon className={danger ? "h-4 w-4" : icon} aria-hidden />
      {label}
    </Menu.Item>
  );
  return (
    <>
      <Menu.Root>
        <Menu.Trigger
          aria-label={t("teamSquad.menu")}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-[var(--border)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content
            align="end"
            sideOffset={6}
            className="z-50 min-w-52 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] p-1 text-[var(--text-primary)] shadow-[var(--shadow-md)]"
          >
            {invite && (
              <Menu.Item className={item} onSelect={() => void invite()}>
                <Link2 className={icon} aria-hidden />
                {t("teamSquad.inviteLink")}
              </Menu.Item>
            )}
            {isOwner && entry("rename", Pencil, t("teamSquad.rename"))}
            {isOwner && entry("link", RefreshCw, t("teamSquad.newLink"))}
            {isOwner && others.length > 0 && entry("transfer", ArrowRightLeft, t("teamSquad.transfer"))}
            {entry("leave", LogOut, t("teamSquad.leave"))}
            {isOwner && entry("delete", Trash2, t("teamSquad.deleteTeam"), true)}
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {open && <Dialogs {...props} open={open} close={() => setOpen(null)} />}
    </>
  );
}

function Dialogs({ team, meId, isOwner, pays, others, open, close }: SquadMenuProps & { open: DialogName; close: () => void }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const { call, busy } = useTeamCall(team.id);
  const [name, setName] = useState(team.name);
  const [tag, setTag] = useState(team.tag ?? "");
  const [typed, setTyped] = useState("");
  const [heir, setHeir] = useState(others[0]?.id ?? "");
  /** The team is gone for the viewer: back to their list. */
  const exit = () => {
    router.push("/team?all=1");
    router.refresh();
  };
  const passOn = (refresh: boolean) => call(`/members/${heir}`, "PATCH", { role: "OWNER" }, { refresh });

  const heirField = (
    <label className="block space-y-1.5">
      <span>{t("teamSquad.newOwner")}</span>
      <select
        value={heir}
        onChange={(e) => setHeir(e.target.value)}
        className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-4)] px-3 text-[var(--text-primary)] focus:border-[var(--accent)] focus:shadow-[0_0_0_3px_var(--accent-glow)] focus:outline-none pointer-coarse:h-11"
      >
        {others.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </label>
  );

  if (open === "rename") {
    return (
      <SquadDialog title={t("teamSquad.rename")} onClose={close}>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await call("", "PATCH", { name: name.trim(), tag: tag.trim() || null })) {
              toast({ title: t("common.saved"), variant: "success" });
              close();
            }
          }}
        >
          <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
            <label className="block space-y-1.5">
              <span>{t("team.name")}</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={TEAM_NAME_MAX} />
            </label>
            <label className="block space-y-1.5">
              <span>{t("team.tag")}</span>
              <Input value={tag} onChange={(e) => setTag(e.target.value)} maxLength={TEAM_TAG_MAX} />
            </label>
          </div>
          <DialogActions action={t("common.save")} onCancel={close} disabled={busy || name.trim().length < 2} />
        </form>
      </SquadDialog>
    );
  }
  if (open === "link") {
    return (
      <SquadDialog title={t("teamSquad.newLinkTitle")} onClose={close}>
        <p>{t("teamSquad.newLinkBody")}</p>
        <DialogActions
          action={t("teamSquad.newLinkDo")}
          onCancel={close}
          disabled={busy}
          onAction={async () => {
            if (await call("", "PATCH", { regenerateInvite: true })) {
              toast({ title: t("teamSquad.newLinkDone"), variant: "success" });
              close();
            }
          }}
        />
      </SquadDialog>
    );
  }
  if (open === "transfer") {
    return (
      <SquadDialog title={t("teamSquad.transfer")} onClose={close}>
        {heirField}
        <p>{t("teamSquad.transferBody")}</p>
        <DialogActions
          action={t("teamSquad.transfer")}
          onCancel={close}
          disabled={busy || !heir}
          onAction={async () => {
            if (await passOn(true)) close();
          }}
        />
      </SquadDialog>
    );
  }
  if (open === "leave") {
    const handOver = isOwner && others.length > 0;
    return (
      <SquadDialog title={t("teamSquad.leaveTitle", { team: team.name })} onClose={close}>
        {handOver && heirField}
        <p>{t(others.length === 0 ? "teamSquad.leaveAlone" : "teamSquad.leaveBody")}</p>
        {pays && others.length > 0 && <p className="text-[var(--warning)]">{t("teamSquad.leavePays")}</p>}
        <DialogActions
          danger
          action={t("teamSquad.leave")}
          onCancel={close}
          disabled={busy || (handOver && !heir)}
          onAction={async () => {
            // The chosen heir first: on its own, leaving would pick one.
            if (handOver && !(await passOn(false))) return;
            if (await call(`/members/${meId}`, "DELETE", undefined, { refresh: false })) exit();
            else router.refresh();
          }}
        />
      </SquadDialog>
    );
  }
  return (
    <SquadDialog title={t("teamSquad.deleteTitle", { team: team.name })} onClose={close}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (typed.trim() === team.name.trim() && (await call("", "DELETE", undefined, { refresh: false }))) exit();
        }}
      >
        <p>{t("teamSquad.deleteBody")}</p>
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={team.name} aria-label={t("team.name")} autoComplete="off" />
        <DialogActions danger action={t("teamSquad.deleteTeam")} onCancel={close} disabled={busy || typed.trim() !== team.name.trim()} />
      </form>
    </SquadDialog>
  );
}
