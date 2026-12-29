"use client";

import * as Radix from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

/** Window of the tactics screens: title, close button, content. */
export function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  const t = useT();
  return (
    <Radix.Root open onOpenChange={(open) => !open && onClose()}>
      <Radix.Portal>
        <Radix.Overlay className="fixed inset-0 z-[60] bg-[var(--overlay)]" />
        <Radix.Content
          aria-describedby={undefined}
          className={cn(
            "fixed left-1/2 top-1/2 z-[61] flex max-h-[calc(100dvh-24px)] w-[min(440px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-[var(--border-hover)] bg-[var(--surface-1)] text-[var(--text-primary)] shadow-[var(--shadow-lg)] focus:outline-none",
            wide && "w-[min(720px,calc(100vw-24px))] lg:w-[960px]"
          )}
        >
          <header className="flex min-h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] pl-4 pr-2 sm:pl-5">
            <Radix.Title className="truncate font-display text-base font-semibold">{title}</Radix.Title>
            <Radix.Close
              aria-label={t("teamTactics.close")}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <X className="h-4 w-4" aria-hidden />
            </Radix.Close>
          </header>
          <div className="min-h-0 overflow-y-auto">{children}</div>
        </Radix.Content>
      </Radix.Portal>
    </Radix.Root>
  );
}
