"use client";

import * as Dialog from "@radix-ui/react-dialog";

/** Small confirmation window (Esc, focus trap and focus return come from Radix). */
export function SettingsDialog({
  open,
  onClose,
  title,
  body,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-[var(--overlay)] animate-fade-in" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[61] max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-5 shadow-[var(--shadow-lg)] focus:outline-none sm:p-6">
          <Dialog.Title className="font-display text-lg font-semibold text-[var(--text-primary)]">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-[var(--text-secondary)]">{body}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Buttons row of a dialog: stacked on phones, right-aligned above. */
export function DialogActions({ children }: { children: React.ReactNode }) {
  return <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">{children}</div>;
}
