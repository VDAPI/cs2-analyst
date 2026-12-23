"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/client";

/** "You accept the terms and the privacy policy", under every button that makes an account. */
export function Consent() {
  const t = useT();
  return (
    <p className="text-xs leading-relaxed text-[var(--text-tertiary)]">
      {t("auth.consentBefore")} <LegalLink href="/terms">{t("legal.termsLink")}</LegalLink> {t("auth.consentAnd")}{" "}
      <LegalLink href="/privacy">{t("legal.privacyLink")}</LegalLink>.
    </p>
  );
}

/** Inline, so the sentence keeps its line height; the padding widens the tap area. */
function LegalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="whitespace-nowrap py-2 font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)]">
      {children}
    </Link>
  );
}
