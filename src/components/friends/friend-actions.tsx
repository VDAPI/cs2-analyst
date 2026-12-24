"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus, RefreshCw, UserPlus, X } from "lucide-react";
import { Button, InfoPopover, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { shareOrCopy } from "@/components/share/share-button";
import { cn } from "@/lib/utils/cn";

async function call(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } });
}

/** Copies the invite link, or hands it to the share sheet on phones. */
function useInvite(path: string) {
  const t = useT();
  const toast = useToast();
  return async () => {
    const url = new URL(path, window.location.origin).toString();
    const ok = await shareOrCopy(url, t("friends.inviteSheet"));
    if (ok === "sheet") return;
    toast(ok ? { title: t("friends.inviteCopied"), variant: "success" } : { title: url, variant: "info", duration: 15000 });
  };
}

/** Replaces the invite link, so the old one stops working. */
function ResetInviteButton() {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function reset() {
    if (!window.confirm(t("friends.inviteResetConfirm"))) return;
    setBusy(true);
    try {
      const res = await call("/api/friends/code", { method: "POST", body: JSON.stringify({ reset: true }) });
      if (!res.ok) throw new Error(String(res.status));
      toast({ title: t("friends.inviteReset"), variant: "success" });
      // Every copy button on the page takes the link from the server.
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="-ml-3 mt-1.5"
      onClick={reset}
      disabled={busy}
    >
      <RefreshCw className={cn("h-3.5 w-3.5", busy && "animate-spin")} aria-hidden />
      {t("friends.inviteNew")}
    </Button>
  );
}

/** What friends see of the player; next to every invite. */
export function PrivacyInfo({ className }: { className?: string }) {
  const t = useT();
  return (
    <InfoPopover label={t("friends.privacyLabel")} className={className}>
      {t("friends.privacy")}
    </InfoPopover>
  );
}

/** The only place with the invite link: the address, what friends will see, the screen's one lime button and, apart from it, a way to replace the link. */
export function InviteLink({ path }: { path: string }) {
  const t = useT();
  const copy = useInvite(path);
  // The host is only known in the browser; set after mount so the server render matches.
  const [host, setHost] = useState("");
  useEffect(() => setHost(window.location.host), []);

  return (
    <div className="w-full">
      <div className="flex gap-2">
        <div className="flex h-11 min-w-0 flex-1 items-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)] pr-2.5 has-[input:focus-visible]:shadow-[0_0_0_2px_var(--accent-glow)] md:h-10">
          <input
            readOnly
            data-invite-link
            aria-label={t("friends.inviteLink")}
            value={`${host}${path}`}
            onFocus={(e) => e.currentTarget.select()}
            className="h-full min-w-0 flex-1 text-ellipsis rounded-lg bg-transparent pl-3 pr-2 font-mono text-xs text-[var(--text-secondary)] focus-visible:outline-none"
          />
          <PrivacyInfo />
        </div>
        <Button type="button" variant="cta" onClick={copy} className="shrink-0 px-4">
          <Copy className="h-4 w-4" aria-hidden />
          {t("friends.inviteCopy")}
        </Button>
      </div>
      <ResetInviteButton />
    </div>
  );
}

/** One action button on a person row; accept and add carry their name, the rest is an X. */
export function FriendAction({
  kind,
  id,
  userId,
  name,
}: {
  kind: "accept" | "decline" | "cancel" | "remove" | "request";
  /** Friendship row id (all but "request"). */
  id?: string;
  /** Suggested user ("request"). */
  userId?: string;
  name: string;
}) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run() {
    if (kind === "remove" && !window.confirm(t("friends.removeConfirm", { name }))) return;
    setBusy(true);
    try {
      const res =
        kind === "request"
          ? await call("/api/friends", { method: "POST", body: JSON.stringify({ userId }) })
          : kind === "accept"
            ? await call(`/api/friends/${id}`, { method: "PATCH", body: JSON.stringify({ action: "accept" }) })
            : await call(`/api/friends/${id}`, { method: "DELETE" });
      if (res.status === 409) {
        toast({ title: t("friends.limit"), variant: "error" });
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      if (kind === "request") toast({ title: t("friends.requestSent", { name }), variant: "success" });
      if (kind === "accept") toast({ title: t("friends.accepted", { name }), variant: "success" });
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  const label = {
    accept: t("friends.accept"),
    decline: t("friends.decline"),
    cancel: t("friends.cancelRequest"),
    remove: t("friends.remove"),
    request: t("friends.add"),
  }[kind];
  const Icon = kind === "request" ? Plus : X;
  const iconOnly = kind !== "accept" && kind !== "request";
  return (
    <Button
      type="button"
      size={iconOnly ? "icon" : "sm"}
      variant={kind === "accept" ? "primary" : kind === "request" ? "secondary" : "ghost"}
      onClick={run}
      disabled={busy}
      aria-label={`${label}: ${name}`}
      title={iconOnly ? label : undefined}
    >
      {kind !== "accept" && <Icon className="h-4 w-4" aria-hidden />}
      {!iconOnly && label}
    </Button>
  );
}

/** "Add friend" on an invite link page. */
export function AcceptInviteButton({ code, name }: { code: string; name: string }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      const res = await call("/api/friends/add", { method: "POST", body: JSON.stringify({ code }) });
      // The link was replaced while this page was open: the page says so itself.
      if (res.status === 404) {
        router.refresh();
        return;
      }
      if (res.status === 409) {
        toast({ title: t("friends.limit"), variant: "error" });
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      toast({ title: t("friends.accepted", { name }), variant: "success" });
      router.push("/friends");
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button type="button" variant="cta" size="lg" onClick={run} disabled={busy} className="w-full sm:w-auto">
      <UserPlus className="h-4 w-4" aria-hidden />
      {t("friends.addFromInvite")}
    </Button>
  );
}
