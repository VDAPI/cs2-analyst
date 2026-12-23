"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

/** Dialog of the roster screen: a title, the content, closed with Esc, the cross or a tap outside. */
export function SquadDialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-[var(--overlay)]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[61] flex max-h-[calc(100dvh-24px)] w-[min(440px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-y-auto rounded-lg border border-[var(--border-hover)] bg-[var(--surface-1)] shadow-[var(--shadow-lg)] focus:outline-none"
        >
          <header className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--border)] pl-5 pr-2">
            <Dialog.Title className="min-w-0 truncate font-display text-base font-semibold">{title}</Dialog.Title>
            <Dialog.Close
              aria-label={t("teamSquad.close")}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <X className="h-4 w-4" aria-hidden />
            </Dialog.Close>
          </header>
          <div className="flex flex-col gap-4 p-5 text-sm text-[var(--text-secondary)]">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Cancel and the action itself; the submit button when the dialog's content is a form. */
export function DialogActions({
  action,
  onAction,
  onCancel,
  disabled,
  danger = false,
}: {
  action: string;
  /** Left out inside a form. */
  onAction?: () => void;
  onCancel: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  const t = useT();
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="secondary" onClick={onCancel}>
        {t("common.cancel")}
      </Button>
      <Button type={onAction ? "button" : "submit"} variant={danger ? "danger" : "primary"} onClick={onAction} disabled={disabled}>
        {action}
      </Button>
    </div>
  );
}
