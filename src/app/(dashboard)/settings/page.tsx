import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { ChevronRight, Download, Gamepad2, KeyRound } from "lucide-react";
import { RecoveryCodeDialog } from "@/components/auth/recovery-code-dialog";
import { PageHeader, buttonVariants } from "@/components/ui";
import { authOptions, isSteamLoginEnabled } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { maskWebhookUrl } from "@/lib/discord/link";
import { discordConfig } from "@/lib/discord/rest";
import { faceitOAuthBaseUrl, isFaceitLinkConfigured } from "@/lib/faceit/oauth";
import { getT } from "@/lib/i18n/server";
import { checkMonthlyDemoLimit } from "@/lib/limits";
import { suggestSlug } from "@/lib/sharing/share";
import { slugSuffix } from "@/lib/sharing/token";
import { steamHistoryAvailable } from "@/lib/steam/match-history";
import { DeleteAccount } from "./delete-account";
import { FaceitRow } from "./faceit-row";
import { InstallRow } from "./install-row";
import { LinkNotice } from "./link-notice";
import { NotificationsGroup } from "./notifications-group";
import { PlanCard } from "./plan-card";
import { ProfileCard } from "./profile-card";
import { PublicProfileRow } from "./public-profile-row";
import { SettingsGroup, SettingsRow, StatusDot } from "./settings-row";
import { SharesRow } from "./shares-row";
import { SteamRow } from "./steam-row";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ linked?: string; error?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  const [{ t }, { linked, error }, user, usage, shares] = await Promise.all([
    getT(),
    searchParams,
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        email: true,
        image: true,
        steamId: true,
        faceitId: true,
        faceitNickname: true,
        steamAuthCode: true,
        publicProfile: true,
        publicSlug: true,
        password: true,
        recoveryCodeHash: true,
        discordUsername: true,
        discordId: true,
        discordNotify: true,
        discordWebhookUrl: true,
      },
    }),
    checkMonthlyDemoLimit(userId),
    prisma.share.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, token: true, kind: true, roundNumber: true, views: true, createdAt: true, match: { select: { map: true } } },
    }),
  ]);
  if (!user) redirect("/login");

  const premierOn = Boolean(user.steamAuthCode) && steamHistoryAvailable();

  return (
    <div className="max-w-6xl space-y-5">
      <PageHeader title={t("settings.title")} />
      <LinkNotice linked={linked} error={error} />

      <div className="grid gap-4 lg:grid-cols-2 lg:gap-5">
        <div className="min-w-0 space-y-4 lg:space-y-5">
          <ProfileCard name={user.name} email={user.email} image={user.image} />
          <PlanCard plan={usage.plan} used={usage.used} limit={usage.limit} />
          <SettingsGroup title={t("settings.accountsTitle")}>
            <FaceitRow
              account={user.faceitId && (user.faceitNickname ?? user.faceitId)}
              available={isFaceitLinkConfigured()}
              origin={faceitOrigin()}
            />
            <SteamRow steamId={user.steamId} available={isSteamLoginEnabled()} />
            <SettingsRow
              icon={<Gamepad2 className="h-[18px] w-[18px]" />}
              tone="accent"
              title="Premier"
              info={t("settings.premierHint")}
              status={<StatusDot on={premierOn}>{t(premierOn ? "settings.premierOn" : "settings.premierOff")}</StatusDot>}
              action={
                <Link href="/upload?tab=premier" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                  {t("settings.premierManage")}
                  <ChevronRight className="-mr-1 h-3.5 w-3.5" aria-hidden />
                </Link>
              }
            />
            {user.password && (
              <SettingsRow
                icon={<KeyRound className="h-[18px] w-[18px]" />}
                title={t("auth.codeLabel")}
                action={<RecoveryCodeDialog hasCode={Boolean(user.recoveryCodeHash)} />}
              />
            )}
          </SettingsGroup>
        </div>

        <div className="min-w-0 space-y-4 lg:space-y-5">
          <NotificationsGroup
            discord={{
              username: user.discordId && (user.discordUsername ?? user.discordId),
              notify: user.discordNotify,
              webhook: user.discordWebhookUrl && maskWebhookUrl(user.discordWebhookUrl),
              botConfigured: discordConfig().botToken != null,
            }}
          />
          <SettingsGroup title={t("settings.othersTitle")}>
            <PublicProfileRow
              enabled={user.publicProfile}
              slug={user.publicSlug ?? suggestSlug(user.name ?? user.faceitNickname, slugSuffix())}
            />
            <SharesRow
              shares={shares.map((s) => ({
                id: s.id,
                token: s.token,
                kind: s.kind,
                map: s.match.map,
                round: s.roundNumber,
                views: s.views,
                createdAt: s.createdAt.toISOString(),
              }))}
            />
          </SettingsGroup>
          <SettingsGroup title={t("settings.appTitle")}>
            <InstallRow />
            <SettingsRow
              icon={<Download className="h-[18px] w-[18px]" />}
              title={t("settings.exportTitle")}
              info={t("settings.exportBody")}
              action={
                <a
                  href="/api/user/export"
                  download
                  aria-label={t("settings.exportLabel")}
                  className={buttonVariants({ variant: "secondary", size: "sm" })}
                >
                  {t("settings.exportButton")}
                </a>
              }
            />
          </SettingsGroup>
        </div>
      </div>

      <footer className="flex flex-wrap items-center gap-x-5 text-[13px] text-[var(--text-tertiary)]">
        <Link href="/privacy" className="inline-flex min-h-11 items-center hover:text-[var(--text-primary)]">
          {t("legal.privacy")}
        </Link>
        <Link href="/terms" className="inline-flex min-h-11 items-center hover:text-[var(--text-primary)]">
          {t("legal.terms")}
        </Link>
        <DeleteAccount hasPassword={Boolean(user.password)} />
      </footer>
    </div>
  );
}

function faceitOrigin(): string | null {
  try {
    return new URL(faceitOAuthBaseUrl()).origin;
  } catch {
    return null;
  }
}
