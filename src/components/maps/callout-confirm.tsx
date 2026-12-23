"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui";

export interface CalloutQuestion {
  text: string;
  /** Names of the two buttons: what "yes" does, and staying. */
  yes: string;
  no: string;
  run: () => void;
}

/** Asked only before something that can't be undone: a zone deleted, unsaved paint lost. */
export function CalloutConfirm({ question, onClose }: { question: CalloutQuestion | null; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog.Root open={question !== null} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[110] bg-[var(--overlay)] animate-fade-in" />
        <Dialog.Content
          role="alertdialog"
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[111] w-[min(400px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 space-y-5 rounded-xl border border-[var(--border-hover)] bg-[var(--surface-2)] p-5 shadow-[var(--shadow-lg)] focus:outline-none"
        >
          <Dialog.Title className="text-base font-semibold text-[var(--text-primary)]">{question?.text}</Dialog.Title>
          <div className="flex flex-wrap justify-end gap-2 [&>button]:max-sm:flex-1">
            <Dialog.Close asChild>
              <Button type="button" variant="secondary">
                {question?.no ?? t("calloutMap.cancel")}
              </Button>
            </Dialog.Close>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                onClose();
                question?.run();
              }}
            >
              {question?.yes}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
