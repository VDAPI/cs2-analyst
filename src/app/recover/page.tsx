import type { Metadata } from "next";
import { RecoverForm } from "@/components/auth/recover-form";
import { SteamLoginButton } from "@/components/auth/steam-login";
import { AuthDivider, AuthLink, AuthShell } from "@/components/auth/auth-shell";
import { getT } from "@/lib/i18n/server";
import { isSteamLoginEnabled } from "@/lib/auth";
import { callbackParam } from "@/lib/callback-param";
import { withCallback } from "@/lib/safe-callback";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("auth.recoverMetaTitle") };
}

interface Props {
  searchParams: Promise<{ callbackUrl?: string }>;
}

/** Forgotten password: the app sends no e-mail, so a new one is set with the backup code. */
export default async function RecoverPage({ searchParams }: Props) {
  const callback = await callbackParam(searchParams);
  const { t } = await getT();
  return (
    <AuthShell>
      <RecoverForm callback={callback}>
        {isSteamLoginEnabled() && (
          <>
            <AuthDivider label={t("auth.or")} />
            <SteamLoginButton callback={callback} />
            <p className="-mt-1 text-xs text-[var(--text-tertiary)]">{t("auth.steamLinkedOnly")}</p>
          </>
        )}
        <p className="text-xs text-[var(--text-tertiary)]">{t("auth.recoverNoCode")}</p>
        <p className="-mb-2 -mt-3 text-[13px]">
          <AuthLink href={withCallback("/login", callback)}>{t("auth.signIn")}</AuthLink>
        </p>
      </RecoverForm>
    </AuthShell>
  );
}
