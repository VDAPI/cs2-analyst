import type { Metadata } from "next";
import { CredentialsForm } from "@/components/auth/credentials-form";
import { SteamLoginButton } from "@/components/auth/steam-login";
import { AuthDivider, AuthLink, AuthShell, AuthSplitShell, AuthTitle } from "@/components/auth/auth-shell";
import { AuthHero } from "@/components/auth/auth-hero";
import { Consent } from "@/components/auth/consent";
import { getT } from "@/lib/i18n/server";
import { isSteamLoginEnabled } from "@/lib/auth";
import { callbackParam } from "@/lib/callback-param";
import { inviteCodeIn, withCallback } from "@/lib/safe-callback";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("auth.registerMetaTitle") };
}

interface Props {
  searchParams: Promise<{ callbackUrl?: string }>;
}

export default async function RegisterPage({ searchParams }: Props) {
  const callback = await callbackParam(searchParams);
  const { t } = await getT();
  // From a team invite: that page already offered Steam and signing in.
  if (inviteCodeIn(callback)) {
    return (
      <AuthShell>
        <CredentialsForm mode="register" callback={callback} />
      </AuthShell>
    );
  }
  return (
    <AuthSplitShell
      hero={<AuthHero title={t("auth.heroTitle")} demoLabel={t("auth.heroDemo")} mapLabel={t("auth.heroMapLabel")} />}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <AuthTitle>{t("auth.registerTitle")}</AuthTitle>
          <p className="text-[13px] text-[var(--text-tertiary)]">
            {t("auth.haveAccount")} <AuthLink href={withCallback("/login", callback)}>{t("auth.signIn")}</AuthLink>
          </p>
        </div>
        <CredentialsForm mode="register" callback={callback} />
        {isSteamLoginEnabled() && (
          <>
            <AuthDivider label={t("auth.or")} />
            <SteamLoginButton callback={callback} />
          </>
        )}
        <Consent />
      </div>
    </AuthSplitShell>
  );
}
