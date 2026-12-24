import type { Metadata } from "next";
import { RecoverForm } from "@/components/auth/recover-form";
import { AuthLink, AuthShell } from "@/components/auth/auth-shell";
import { getT } from "@/lib/i18n/server";
import { isSteamLoginEnabled } from "@/lib/auth";
import { callbackParam } from "@/lib/callback-param";
import { contactEmail } from "@/lib/contact";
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
  const contact = contactEmail();
  return (
    <AuthShell>
      <RecoverForm callback={callback}>
        {isSteamLoginEnabled() && (
          // Not the Steam button itself: an unlinked Steam would make a second, empty account here.
          <p className="-mb-2 text-[13px]">
            <AuthLink href={withCallback("/login", callback)}>{t("auth.steamLinkedOnly")}</AuthLink>
          </p>
        )}
        <p className={contact ? "-mt-2 text-[13px]" : "-my-2 text-[13px]"}>
          <AuthLink href={withCallback("/login", callback)}>{t("auth.signIn")}</AuthLink>
        </p>
        {contact && (
          <p className="-mb-2 text-[13px] leading-5 text-[var(--text-secondary)]">
            <span className="block">{t("auth.recoverContact")}</span>
            <a
              href={`mailto:${contact}`}
              className="-mt-2.5 inline-flex min-h-11 items-center break-all font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)]"
            >
              {contact}
            </a>
          </p>
        )}
      </RecoverForm>
    </AuthShell>
  );
}
