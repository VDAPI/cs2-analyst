"use client";

import { useT } from "@/lib/i18n/client";
import { AuthLink } from "./auth-shell";

/** "You accept the terms and the privacy policy", under every button that makes an account. */
export function Consent() {
  const t = useT();
  return (
    <p className="-my-2 text-xs text-[var(--text-tertiary)]">
      {t("auth.consentBefore")} <AuthLink href="/terms">{t("legal.termsLink")}</AuthLink> {t("auth.consentAnd")}{" "}
      <AuthLink href="/privacy">{t("legal.privacyLink")}</AuthLink>.
    </p>
  );
}
