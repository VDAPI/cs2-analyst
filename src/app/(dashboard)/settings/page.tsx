import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { ChevronRight, Download, Gamepad2, KeyRound } from "lucide-react";
import { RecoveryCodeDialog } from "@/components/auth/recovery-code-dialog";
import { Studio, StudioColumns, StudioHeader } from "@/components/studio";
import { buttonVariants } from "@/components/ui";
import { authOptions, isSteamLoginEnabled } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { maskWebhookUrl } from "@/lib/discord/link";
import { discordConfig } from "@/lib/discord/rest";
import { faceitOAuthBaseUrl, isFaceitLinkConfigured } from "@/lib/faceit/oauth";
import { getT } from "@/lib/i18n/server";
import { checkMonthlyDemoLimit } from "@/lib/limits";
import { parsePublicProfileShow, slugShowsNick } from "@/lib/progress/public-profile";
import { suggestSlug } from "@/lib/sharing/share";
import { slugSuffix } from "@/lib/sharing/token";
import { steamHistoryAvailable } from "@/lib/steam/match-history";
import { DataPanel } from "./data-panel";
import { DeleteAccount } from "./delete-account";
import { FaceitRow } from "./faceit-row";
import { KeptStateProvider } from "./kept-state";
import { LinkNotice } from "./link-notice";
import { NotificationsPanel } from "./notifications-panel";
import { OthersPanel } from "./others-panel";
import { PlanCard } from "./plan-card";
import { ProfileCard } from "./profile-card";
import { SettingsPanel } from "./settings-panel";
import { SettingsRow, StatusDot } from "./settings-row";
import { SteamRow } from "./steam-row";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ linked?: string; error?: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;

  const [{ t }, { linked, error }, user, usage, shares, shareCount] = await Promise.all([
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
        publicProfileShow: true,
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
    prisma.share.count({ where: { userId, revokedAt: null } }),
  ]);
  if (!user) redirect("/login");

  const premierOn = Boolean(user.steamAuthCode) && steamHistoryAvailable();

  const linkedAccounts = [user.faceitId, user.steamId, premierOn].filter(Boolean).length;
  const hasCode = Boolean(user.recoveryCodeHash);

  return (
    <Studio>
      <StudioHeader title={t("settings.title")} />
      <LinkNotice linked={linked} error={error} />
      {/* Same split as the columns below, so the hairline runs straight down. */}
      <div className="grid divide-y divide-[var(--border)] border-b border-[var(--border)] @[60rem]/studio:grid-cols-[minmax(0,0.842fr)_minmax(0,1fr)] @[60rem]/studio:divide-x @[60rem]/studio:divide-y-0">
        <ProfileCard name={user.name} email={user.email} image={user.image} />
        <PlanCard plan={usage.plan} used={usage.used} limit={usage.limit} />
      </div>

      <KeptStateProvider>
        <StudioColumns
          left={{
            panels: ["settings.konta", "settings.powiadomienia"],
            content: (
              <>
                <SettingsPanel
                  id="settings.konta"
                  title={t("settings.accountsTitle")}
                  summary={
                    <>
                      {/* Without a code a forgotten password can't be changed, so it shows on the shut panel too. */}
                      {user.password && !hasCode && <StatusDot tone="warning">{t("settings.codeMissingShort")}</StatusDot>}
                      <span>{t("settings.countOf", { n: linkedAccounts, total: 3 })}</span>
                    </>
                  }
                >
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
                    status={
                      <StatusDot tone={premierOn ? "on" : "off"}>
                        {t(premierOn ? "settings.premierOn" : "settings.premierOff")}
                      </StatusDot>
                    }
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
                      info={t("auth.codeHint")}
                      status={
                        <StatusDot tone={hasCode ? "on" : "warning"}>
                          {t(hasCode ? "settings.codeSet" : "settings.codeMissing")}
                        </StatusDot>
                      }
                      action={<RecoveryCodeDialog hasCode={hasCode} />}
                    />
                  )}
                </SettingsPanel>
                <NotificationsPanel
                  discord={{
                    username: user.discordId && (user.discordUsername ?? user.discordId),
                    notify: user.discordNotify,
                    webhook: user.discordWebhookUrl && maskWebhookUrl(user.discordWebhookUrl),
                    botConfigured: discordConfig().botToken != null,
                  }}
                />
              </>
            ),
          }}
          right={{
            panels: ["settings.inni", "settings.dane"],
            content: (
              <>
                <OthersPanel
                  profile={{
                    enabled: user.publicProfile,
                    // Never from the FACEIT nickname: it needs the player's consent, and the address is public.
                    slug: user.publicSlug ?? suggestSlug(user.name, slugSuffix()),
                    nickInAddress: slugShowsNick(user.publicSlug, user.name, user.faceitNickname),
                    show: parsePublicProfileShow(user.publicProfileShow),
                    linked: Boolean(user.steamId || user.faceitNickname),
                  }}
                  shareCount={shareCount}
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
                <DataPanel>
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
                </DataPanel>
              </>
            ),
          }}
        />
      </KeptStateProvider>

      <footer className="flex flex-wrap items-center gap-x-5 border-t border-[var(--border)] px-3 text-[13px] text-[var(--text-tertiary)] sm:px-5">
        <Link href="/privacy" className="inline-flex min-h-11 items-center hover:text-[var(--text-primary)]">
          {t("legal.privacy")}
        </Link>
        <Link href="/terms" className="inline-flex min-h-11 items-center hover:text-[var(--text-primary)]">
          {t("legal.terms")}
        </Link>
        <DeleteAccount hasPassword={Boolean(user.password)} />
      </footer>
    </Studio>
  );
}

function faceitOrigin(): string | null {
  try {
    return new URL(faceitOAuthBaseUrl()).origin;
  } catch {
    return null;
  }
}
