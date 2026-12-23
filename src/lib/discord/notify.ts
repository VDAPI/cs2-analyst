/**
 * "Analysis ready / failed" on Discord (S26): a DM from the bot to the linked
 * account and/or a post to the player's channel webhook. Called from
 * notifyUploadFinished next to the bell and Web Push; never throws.
 */
import type { PrismaClient } from "@prisma/client";
import { isLocale, DEFAULT_LOCALE } from "@/lib/i18n/config";
import type { NotificationData, NotificationKind } from "@/lib/notifications/text";
import { notificationMessage } from "./format";
import { normalizeWebhookUrl } from "./link";
import { appBaseUrl, discordConfig, DiscordApiError, executeWebhook, sendDirectMessage } from "./rest";

export interface DiscordSendResult {
  dm: boolean;
  webhook: boolean;
  /** Why a linked account got no DM: the bot isn't configured, or Discord refused (no shared server / DMs closed). */
  dmError: "no_bot" | "cannot_dm" | "failed" | null;
}

export async function notifyDiscord(
  prisma: PrismaClient,
  userId: string,
  n: { type: NotificationKind; matchId: string | null; data: NotificationData },
  opts: { force?: boolean } = {}
): Promise<DiscordSendResult> {
  const sent: DiscordSendResult = { dm: false, webhook: false, dmError: null };
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { locale: true, discordId: true, discordNotify: true, discordWebhookUrl: true },
  });
  if (!user) return sent;
  // The switch is about direct messages; a saved channel address is its own "on".
  const wantsDm = user.discordNotify || Boolean(opts.force);
  const locale = isLocale(user.locale) ? user.locale : DEFAULT_LOCALE;
  const message = notificationMessage(locale, n, appBaseUrl());

  const { botToken } = discordConfig();
  if (wantsDm && user.discordId && !botToken) sent.dmError = "no_bot";
  if (wantsDm && user.discordId && botToken) {
    try {
      await sendDirectMessage(botToken, user.discordId, message);
      sent.dm = true;
    } catch (err) {
      // 50007: the player shares no server with the bot or closed DMs.
      const code = err instanceof DiscordApiError ? err.code : null;
      sent.dmError = code === 50007 ? "cannot_dm" : "failed";
      console.warn(`[discord] DM failed userId=${userId} code=${code ?? "?"}`, err instanceof Error ? err.message : err);
    }
  }

  // A failed analysis is the player's own business: never post it to a channel.
  const webhook = n.type === "ANALYSIS_FAILED" ? null : normalizeWebhookUrl(user.discordWebhookUrl);
  // The team's channel already gets the team's own message.
  const isTeamChannel =
    webhook !== null &&
    (await prisma.team.count({ where: { discordWebhookUrl: user.discordWebhookUrl, members: { some: { userId } } } })) > 0;
  if (webhook && !isTeamChannel) {
    try {
      await executeWebhook(webhook, message);
      sent.webhook = true;
    } catch (err) {
      // A deleted webhook answers 404 (code 10015): stop posting to it.
      if (err instanceof DiscordApiError && err.status === 404) {
        await prisma.user.update({ where: { id: userId }, data: { discordWebhookUrl: null } });
      }
      console.warn(`[discord] webhook failed userId=${userId}`, err instanceof Error ? err.message : err);
    }
  }
  return sent;
}
