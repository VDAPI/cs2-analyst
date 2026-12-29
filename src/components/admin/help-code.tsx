"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, KeyRound, Loader2, Mail } from "lucide-react";
import { CodeBox, useCopy } from "@/components/auth/recovery-code";
import { Button, buttonVariants, InfoPopover } from "@/components/ui";
import type { AdminUserRow } from "@/lib/admin/data";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/format";
import { formatDateTime } from "@/lib/utils/formatters";
import { MonoDigits } from "./mono-digits";

interface Issued {
  helpCode: string;
  expiresAt: string;
  subject: string;
  message: string;
  localLink: boolean;
}

const REFUSED: Record<NonNullable<AdminUserRow["helpRefusal"]>, MessageKey> = {
  is_admin: "admin.users.help.isAdmin",
  was_admin: "admin.users.help.wasAdmin",
  no_password: "admin.users.help.noPassword",
};

/**
 * A one-time code for a player without a password and a backup code. Anyone can
 * write "I'm that player", so the code goes to the account's own address: it is
 * named before the code exists and next to it, and the ready message is addressed to it.
 */
export function HelpCode({
  user,
  hours,
  onOpenChange,
}: {
  user: AdminUserRow;
  hours: number;
  /** From "Issue a code" until the code is put away. */
  onOpenChange: (open: boolean) => void;
}) {
  const t = useT();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState<Issued | null>(null);
  const letter = useCopy();
  // The pressed button is gone by then: the keyboard goes on from the new step.
  const step = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!asking && !issued) return;
    step.current?.focus({ preventScroll: true });
    step.current?.scrollIntoView({ block: "nearest" }); // clear of the phone's bottom bar
  }, [asking, issued]);

  async function issue() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/users/${user.id}/help-code`, { method: "POST" });
      if (res.ok) {
        setIssued((await res.json()) as Issued);
        setAsking(false);
      } else setError(t(res.status === 429 ? "admin.users.help.limited" : "admin.users.help.failed"));
      router.refresh(); // the line about the last code, or why there can't be one any more
    } catch {
      setError(t("admin.users.help.failed"));
    } finally {
      setBusy(false);
    }
  }

  const refused = user.helpRefusal;
  const last = user.lastHelpCode;

  return (
    <section aria-label={t("admin.users.help.title")} className="mt-3 space-y-2 border-t border-[var(--divider)] pt-3 text-[13px]">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{t("admin.users.help.title")}</h3>
        {!refused && <InfoPopover label={t("admin.users.help.infoLabel")}>{t("admin.users.help.info", { h: hours })}</InfoPopover>}
      </div>

      {refused ? (
        <p className="text-[var(--text-tertiary)]">{t(REFUSED[refused])}</p>
      ) : issued ? (
        <div ref={step} tabIndex={-1} className="scroll-mb-24 space-y-2 outline-none">
          <Recipient email={user.email} />
          <div className="max-w-sm">
            <CodeBox code={issued.helpCode} copyable={false} />
          </div>
          <p className="text-[var(--text-secondary)]">
            {t("admin.users.help.once")} <MonoDigits>{formatDateTime(issued.expiresAt)}</MonoDigits>
          </p>
          {issued.localLink && <p className="text-[var(--warning)]">{t("admin.users.help.localLink")}</p>}
          <div className="flex flex-wrap gap-2">
            <a
              href={`mailto:${encodeURIComponent(user.email ?? "").replace("%40", "@")}?subject=${encodeURIComponent(issued.subject)}&body=${encodeURIComponent(issued.message)}`}
              // A web mailbox must not take the place of this page and its code.
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "primary" })}
            >
              <Mail className="h-4 w-4" aria-hidden />
              {t("admin.users.help.mail")}
            </a>
            <Button variant="secondary" onClick={() => letter.copy(issued.message)}>
              <Copy className="h-4 w-4" aria-hidden />
              {t(letter.state === "copied" ? "auth.copied" : "admin.users.help.copyMail")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setIssued(null);
                onOpenChange(false);
              }}
            >
              {t("admin.users.help.done")}
            </Button>
          </div>
          {letter.state === "failed" && (
            <p className="select-all whitespace-pre-wrap break-words text-[var(--text-secondary)]">{issued.message}</p>
          )}
        </div>
      ) : asking ? (
        <div ref={step} tabIndex={-1} className="scroll-mb-24 space-y-2 outline-none">
          <Recipient email={user.email} />
          {last?.state === "waiting" && <p className="text-[var(--text-secondary)]">{t("admin.users.help.replaces")}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={issue} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {t("admin.users.help.confirm")}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setAsking(false);
                setError("");
                onOpenChange(false);
              }}
              disabled={busy}
            >
              {t("admin.users.cancel")}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="secondary"
          onClick={() => {
            setAsking(true);
            onOpenChange(true);
          }}
        >
          <KeyRound className="h-4 w-4" aria-hidden />
          {t(last ? "admin.users.help.again" : "admin.users.help.issue")}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-[var(--mistake)]">
          {error}
        </p>
      )}
      {last && !issued && (
        <p className="break-words text-xs text-[var(--text-tertiary)]">
          {t(`admin.users.help.${last.state}`)} · {t("admin.users.help.issuedAt")} <MonoDigits>{formatDateTime(last.at)}</MonoDigits>,{" "}
          {last.admin ?? t("admin.users.help.goneAdmin")}
        </p>
      )}
    </section>
  );
}

/** The only address the code may go to. */
function Recipient({ email }: { email: string | null }) {
  const t = useT();
  return (
    <p className="text-[var(--text-secondary)]">
      {t("admin.users.help.onlyTo")}
      <strong className="block select-all break-all text-sm font-semibold text-[var(--text-primary)]">{email}</strong>
    </p>
  );
}
