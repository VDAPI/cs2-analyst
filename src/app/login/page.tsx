import type { Metadata } from "next";
import { CredentialsForm } from "@/components/auth/credentials-form";
import { Consent } from "@/components/auth/consent";
import { SteamLoginButton } from "@/components/auth/steam-login";
import { DevLoginButton } from "@/components/auth/dev-login";
import { AuthDivider, AuthLink, AuthShell, AuthTitle } from "@/components/auth/auth-shell";
import { FormError } from "@/components/auth/auth-fields";
import { getT } from "@/lib/i18n/server";
import { isSteamLoginEnabled } from "@/lib/auth";
import { callbackParam } from "@/lib/callback-param";
import { withCallback } from "@/lib/safe-callback";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("auth.loginMetaTitle") };
}

interface Props {
  // NextAuth sends failed Steam sign-ins back here with ?error=<code>.
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}

export default async function LoginPage({ searchParams }: Props) {
  const { error } = await searchParams;
  const callback = await callbackParam(searchParams);
  const { t } = await getT();
  return (
    <AuthShell>
      <div className="space-y-3">
        <AuthTitle>{t("auth.loginTitle")}</AuthTitle>
        {error && <FormError>{t("auth.steamLoginFailed")}</FormError>}
        <CredentialsForm mode="login" callback={callback} />
        {isSteamLoginEnabled() && (
          <>
            <AuthDivider label={t("auth.or")} />
            <SteamLoginButton callback={callback} />
            <Consent />
          </>
        )}
        <DevLoginButton callback={callback} />
        <div className="-mb-2 flex flex-wrap justify-between gap-x-4 text-[13px]">
          <AuthLink href={withCallback("/recover", callback)}>{t("auth.forgot")}</AuthLink>
          <AuthLink href={withCallback("/register", callback)}>{t("auth.createAccount")}</AuthLink>
        </div>
      </div>
    </AuthShell>
  );
}
