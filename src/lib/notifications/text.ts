/**
 * Notification text, rendered in the reader's language from type + data
 * (nothing language-specific is stored). Shared by the bell (client) and the
 * push sender (worker).
 */
import { failureReason, isFailureReason, type FailureReason } from "@/lib/uploads/failure";
import { mapDisplayName } from "@/lib/utils/mapNames";
import type { TFunction } from "@/lib/i18n/translate";

export type NotificationKind = "ANALYSIS_DONE" | "ANALYSIS_FAILED" | "FRIEND_REQUEST" | "FRIEND_ACCEPTED" | "HELP_CODE_ISSUED";

export interface NotificationData {
  map?: string | null;
  score?: string | null;
  fileName?: string | null;
  /** Why the analysis failed. */
  failure?: FailureReason | null;
  /** Friend notifications (S25): the other player's name. */
  name?: string | null;
}

export interface NotificationView {
  title: string;
  body: string;
  /** Where a click goes. */
  url: string;
}

function matchLabel(t: TFunction, data: NotificationData): string {
  if (data.map) return [mapDisplayName(data.map), data.score].filter(Boolean).join(" ");
  if (data.fileName) return data.fileName;
  return t("notifications.unknownMatch");
}

export function notificationView(
  t: TFunction,
  n: { type: NotificationKind; matchId: string | null; data: NotificationData }
): NotificationView {
  if (n.type === "HELP_CODE_ISSUED") {
    return { title: t("notifications.helpCodeTitle"), body: t("notifications.helpCodeBody"), url: "/settings" };
  }
  if (n.type === "FRIEND_REQUEST" || n.type === "FRIEND_ACCEPTED") {
    const name = n.data.name || t("notifications.someone");
    return n.type === "FRIEND_REQUEST"
      ? { title: t("notifications.friendRequestTitle"), body: t("notifications.friendRequestBody", { name }), url: "/friends" }
      : { title: t("notifications.friendAcceptedTitle"), body: t("notifications.friendAcceptedBody", { name }), url: "/friends" };
  }
  const match = matchLabel(t, n.data);
  if (n.type === "ANALYSIS_DONE") {
    return {
      title: t("notifications.doneTitle"),
      body: t("notifications.doneBody", { match }),
      url: n.matchId ? `/matches/${n.matchId}` : "/matches",
    };
  }
  return {
    title: t("notifications.failedTitle"),
    body: n.data.failure
      ? t("notifications.failedBody", { match, error: t(`queue.failure.${n.data.failure}`) })
      : t("notifications.failedBodyNoError", { match }),
    url: "/matches",
  };
}

/** Parses the Json column defensively (rows are written by us, but typed as Json). */
export function toNotificationData(json: unknown): NotificationData {
  if (typeof json !== "object" || json === null) return {};
  const o = json as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  // Notifications from before the reasons hold the server's error text.
  const failure = isFailureReason(o.failure) ? o.failure : str(o.error) ? failureReason(str(o.error)) : null;
  return { map: str(o.map), score: str(o.score), fileName: str(o.fileName), failure, name: str(o.name) };
}
