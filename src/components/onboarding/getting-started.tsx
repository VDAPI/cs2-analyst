"use client";

import Link from "next/link";
import { ClipboardCheck, Eye, ListChecks, Link2, Upload, type LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";

const STEPS: { icon: LucideIcon; title: MessageKey; href?: string }[] = [
  { icon: Upload, title: "onboarding.start.step1", href: "/upload" },
  { icon: ListChecks, title: "onboarding.start.step2" },
  { icon: ClipboardCheck, title: "onboarding.start.step3" },
];

/**
 * Next steps for a player with nothing analysed yet (S21): upload a demo (the
 * one lime CTA), link FACEIT, or look at the public example report first.
 * Goes in an empty state's `action`.
 */
export function StartActions({
  faceit = true,
  upload = "cta",
}: {
  /** Offer linking FACEIT (off when it is linked, or on tools that only read demos). */
  faceit?: boolean;
  /** "primary" when the screen already has its lime CTA. */
  upload?: "cta" | "primary";
}) {
  const t = useT();
  return (
    <>
      <Link href="/upload" className={buttonVariants({ variant: upload })}>
        <Upload className="h-4 w-4" aria-hidden />
        {t("onboarding.start.upload")}
      </Link>
      {faceit && (
        <Link href="/settings" className={buttonVariants({ variant: "secondary" })}>
          <Link2 className="h-4 w-4" aria-hidden />
          {t("onboarding.start.faceit")}
        </Link>
      )}
      <Link href="/demo" className={buttonVariants({ variant: "ghost" })}>
        <Eye className="h-4 w-4" aria-hidden />
        {t("onboarding.start.example")}
      </Link>
    </>
  );
}

/**
 * /matches before the first match (S21): what happens, in three short steps,
 * and what to do besides the header's lime "Dodaj mecze". Sits in the studio
 * frame, so it draws no card of its own.
 */
export function GettingStarted({ faceit = true }: { faceit?: boolean }) {
  const t = useT();
  return (
    <section data-testid="getting-started" aria-label={t("onboarding.start.title")}>
      <ol className="grid border-b border-[var(--border)] md:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, href }, i) => (
          <li
            key={title}
            className="relative flex items-center gap-3.5 border-[var(--border)] px-3 py-4 not-first:border-t sm:px-5 md:py-8 md:not-first:border-l md:not-first:border-t-0"
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-[var(--accent-muted)]">
              <Icon className="h-5 w-5 text-[var(--accent)]" aria-hidden />
            </span>
            <span className="font-display text-base font-semibold text-[var(--text-primary)]">
              <span className="mr-2 font-mono text-[var(--text-tertiary)]">{i + 1}</span>
              {href ? (
                <Link href={href} className="outline-none after:absolute after:inset-0 hover:underline focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]">
                  {t(title)}
                </Link>
              ) : (
                t(title)
              )}
            </span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2 px-3 py-4 sm:flex-row sm:px-5">
        <Link href="/demo" className={buttonVariants({ variant: "secondary" })}>
          <Eye className="h-4 w-4" aria-hidden />
          {t("onboarding.start.example")}
        </Link>
        {faceit && (
          <Link href="/settings" className={buttonVariants({ variant: "ghost" })}>
            <Link2 className="h-4 w-4" aria-hidden />
            {t("onboarding.start.faceit")}
          </Link>
        )}
      </div>
    </section>
  );
}
