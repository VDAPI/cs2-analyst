/** A public link and the words that describe it, for its page and its picture. Server only. */
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { FINDING_TYPES_EN } from "@/lib/coach/catalog-en";
import { clipDuration, highlightTitle, replayClipText, type ClipShare } from "@/lib/clips/clip";
import { parseClipShare } from "@/lib/clips/clip-schema";
import { withOwnDrawings } from "@/lib/clips/own-drawings";
import { findingDef, isFindingType } from "@/lib/findings/catalog";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { fmtClock } from "@/lib/replay/clock";
import { clockByNote } from "@/lib/replay/notes-load";
import { shareStands } from "@/lib/sharing/access";
import { isShareToken } from "@/lib/sharing/share";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { REPORT_MATCH_SELECT } from "@/app/(dashboard)/report/[matchId]/report-data";

export type LoadedShare = NonNullable<Awaited<ReturnType<typeof loadShare>>>;

/** A live link, or null: turned off, its author left the team, or the analysis is gone. `clip` has its author's drawings only. */
export const loadShare = cache(async (token: string) => {
  if (!isShareToken(token)) return null;
  const share = await prisma.share.findUnique({
    where: { token },
    include: {
      user: { select: { name: true, locale: true } },
      match: {
        select: {
          ...REPORT_MATCH_SELECT,
          date: true,
          upload: { select: { deletedAt: true, userId: true } },
        },
      },
    },
  });
  if (!share || share.revokedAt || !share.match.upload || share.match.upload.deletedAt) return null;
  if (!(await shareStands(share, share.match.upload.userId))) return null;
  const parsed = share.kind === "clip" ? parseClipShare(share.clip) : null;
  const clip = parsed && share.roundNumber != null ? await withOwnDrawings(prisma, parsed, { matchId: share.matchId, round: share.roundNumber, authorId: share.userId }) : null;
  return { ...share, clip };
});

/** Seconds on the game clock at a tick of the link's round, "1:17". */
export async function shareClock(share: LoadedShare, tick: number): Promise<string> {
  const clocks = await clockByNote(prisma, share.match.id, [{ id: "at", roundNumber: share.roundNumber ?? 1, tick }]);
  return fmtClock(clocks.get("at") ?? 0);
}

export interface ShareText {
  title: string;
  /** Nicks of who it is about; none for the whole map. */
  people: string[];
  /** The same in one line. */
  names: string;
  /** Burned into the film under the title. */
  subtitle: string;
  /** Part of the file's name instead of the title. */
  file?: string;
  /** The title says the round already. */
  saysRound: boolean;
}

/** Title of a shared clip: the highlight ("Clutch 1v3"), the mistake's name, or when it was. */
export async function clipText(t: TFunction, locale: Locale, share: LoadedShare, clip: ClipShare): Promise<ShareText> {
  const map = mapDisplayName(share.match.map);
  const round = share.roundNumber ?? 1;
  const nameOf = new Map(share.match.players.map((p) => [p.steamId, p.name]));
  const people = (clip.players?.length ? clip.players : share.steamId ? [share.steamId] : []).map((id) => nameOf.get(id) ?? id);
  const names = people.join(", ");
  if (clip.kind === "replay") {
    const kills = clip.kills ?? 0;
    const cut = replayClipText(t, { round, clock: await shareClock(share, clip.from), map, player: names || null, kills });
    return { ...cut, people, names, saysRound: !names || kills < 2 };
  }
  const title =
    clip.kind === "finding" && clip.findingType && isFindingType(clip.findingType)
      ? locale === "en"
        ? FINDING_TYPES_EN[clip.findingType].label
        : findingDef(clip.findingType).label
      : highlightTitle(t, clip);
  return { title, people, names, subtitle: [names, map, `R${round}`].filter(Boolean).join(" · "), saysRound: false };
}

/** What a chat shows under the link: one line of title, one of facts. */
export async function linkText(t: TFunction, locale: Locale, share: LoadedShare): Promise<{ title: string; description: string }> {
  const { match, clip } = share;
  const map = mapDisplayName(match.map);
  const score = `${match.scoreCT}:${match.scoreT}`;
  const player = match.players.find((p) => p.steamId === share.steamId)?.name;
  const by = share.user.name ? t("shared.sharedBy", { name: share.user.name }) : null;
  const where = t("shared.momentTitle", { map, round: share.roundNumber ?? 1 });
  const line = (...parts: Array<string | null | undefined | false>) => parts.filter(Boolean).join(" · ");
  if (clip) {
    const text = await clipText(t, locale, share, clip);
    return {
      title: line(text.title, text.names),
      description: line(text.saysRound ? `${map} ${score}` : `${where} · ${score}`, `${Math.max(1, Math.round(clipDuration(clip.segments)))} s`, by),
    };
  }
  if (share.kind === "moment") return { title: line(where, player), description: line(score, by) };
  return { title: line(t("shares.report", { map }), player), description: line(score, by) };
}
