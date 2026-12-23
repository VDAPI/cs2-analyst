"use client";

import Link from "next/link";
import { Eye, Link2, Upload } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { useT } from "@/lib/i18n/client";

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
 * /matches before the first match (S21): what happens, in one line,
 * and what to do besides the header's lime "Dodaj mecze". Sits in the studio
 * frame, so it draws no card of its own.
 */
export function GettingStarted({ faceit = true }: { faceit?: boolean }) {
  const t = useT();
  return (
    <section data-testid="getting-started" aria-label={t("onboarding.start.title")}>
      <p className="px-3 pt-4 font-display text-[17px] font-semibold text-[var(--text-primary)] sm:px-5">{t("onboarding.start.line")}</p>
      <div className="flex flex-col gap-2 px-3 py-4 sm:flex-row sm:px-5">
        <Link href="/demo" className={buttonVariants({ variant: "primary" })}>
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
