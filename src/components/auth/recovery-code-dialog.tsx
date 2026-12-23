"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { CodeHeading, MakeRecoveryCode, RecoveryCode } from "./recovery-code";

/**
 * Settings: a button that makes a (new) backup code after asking for the
 * password. Only for accounts with a password; `hasCode` = the account has a
 * code now (`User.recoveryCodeHash` is set), which the new one replaces.
 */
export function RecoveryCodeDialog({ hasCode }: { hasCode: boolean }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setOpen(false);
    setCode(null);
    router.refresh(); // hasCode comes from the server
  }
  // A click outside must not throw away a code that is shown only once, or is on its way.
  const keepCode = (e: Event) => {
    if (code || busy) e.preventDefault();
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <Dialog.Trigger asChild>
        <Button variant="secondary" size="sm">
          {hasCode ? t("auth.codeRemake") : t("auth.codeMake")}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)]" />
        <Dialog.Content
          onEscapeKeyDown={keepCode}
          onInteractOutside={keepCode}
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-sm -translate-x-1/2 -translate-y-1/2 space-y-3 overflow-y-auto rounded-2xl border border-[var(--border-hover)] bg-[var(--surface-1)] p-4 shadow-[var(--shadow-lg)] outline-none md:p-6"
        >
          <Dialog.Title className="sr-only">{t("auth.codeLabel")}</Dialog.Title>
          <CodeHeading as="h2" title={code ? t("auth.codeTitle") : t("auth.codeLabel")} />
          <Dialog.Description className="text-[13px] text-[var(--text-secondary)]">
            {hasCode && !code ? t("auth.codeReplaces") : t("auth.codeHint")}
          </Dialog.Description>
          {code ? (
            <RecoveryCode code={code} onDone={close} doneLabel={t("auth.done")} />
          ) : (
            <MakeRecoveryCode onCode={setCode} onBusy={setBusy} onCancel={close} cancelLabel={t("common.cancel")} />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
