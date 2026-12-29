import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { EmptyState, PageHeader } from "@/components/ui";
import { PublicShell } from "@/components/share/public-shell";
import { ClipPlayer } from "@/components/clips/clip-player";
import { reportClipContext } from "@/lib/findings/player-report";
import { fmtClock } from "@/lib/replay/clock";
import { loadPublicNotes, type PublicNote } from "@/lib/replay/notes-load";
import { ownMatchWhere } from "@/lib/sharing/access";
import { momentRange, momentReplayPath } from "@/lib/sharing/share";
import type { ClipPin } from "@/lib/canvas/clip-render";
import { replayClipText, type ClipShare } from "@/lib/clips/clip";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { ReportBody } from "@/app/(dashboard)/report/[matchId]/report-body";
import { asReportTab, loadReport } from "@/app/(dashboard)/report/[matchId]/report-data";
import { resolveLocale, type Locale } from "@/lib/i18n/config";
import { createT, type TFunction } from "@/lib/i18n/translate";
import { clipText, linkText, loadShare, shareClock, type LoadedShare } from "./share-data";

interface Props {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ tab?: string; s?: string }>;
}

/** The page is in the visitor's language, the words a chat shows under the link in its author's (a bot has none). */
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const share = await loadShare((await params).token);
  if (!share) return { title: "CS2 Analyst", robots: { index: false } };
  const { t, locale } = await getT();
  const spoken = resolveLocale(share.user.locale, null);
  const [page, link] = await Promise.all([linkText(t, locale, share), linkText(createT(spoken), spoken, share)]);
  return {
    title: `${page.title} — CS2 Analyst`,
    description: page.description,
    robots: { index: false, follow: false },
    openGraph: { type: "website", siteName: "CS2 Analyst", ...link },
    twitter: { card: "summary_large_image", ...link },
  };
}

/** The rule of the replay page itself. */
async function mayOpenReplay(matchId: string): Promise<boolean> {
  const where = await ownMatchWhere(matchId, { allowTeam: true });
  return !!where && (await prisma.match.count({ where })) > 0;
}

interface SharedFilm {
  round: number;
  clip: ClipShare;
  /** Burned into the picture and the file. */
  title: string;
  subtitle: string;
  file?: string;
  /** Where the replay opens: a clip's start, or the very moment of a mistake or a moment link. */
  opensAt: number;
  /** The link author's notes inside the seconds it plays, never teammates'; a clip draws its own. */
  notes: PublicNote[];
  pins?: ClipPin[];
}

/** What a clip or moment link plays; null for a report link, or a row that can't be read. */
async function sharedFilm(share: LoadedShare, t: TFunction, locale: Locale): Promise<SharedFilm | null> {
  const { clip, roundNumber: round, tick } = share;
  if (round == null) return null;
  if (clip) {
    const { title, subtitle, file } = await clipText(t, locale, share, clip);
    return { round, clip, title, subtitle, file, opensAt: clip.kind === "finding" ? clip.focus : clip.from, notes: [] };
  }
  if (share.kind !== "moment" || tick == null) return null;
  const range = momentRange(tick);
  const [notes, clock] = await Promise.all([loadPublicNotes(prisma, share.matchId, share.userId, { round, tick }), shareClock(share, tick)]);
  return {
    round,
    clip: { ...range, segments: [range], focus: tick, kind: "replay", marks: [], follow: share.steamId != null },
    ...replayClipText(t, {
      round,
      clock,
      map: mapDisplayName(share.match.map),
      player: share.match.players.find((p) => p.steamId === share.steamId)?.name ?? null,
      kills: 0,
    }),
    opensAt: tick,
    notes,
    pins: notes.flatMap((n, i) => (n.pin ? [{ ...n.pin, tick: n.tick, label: String(i + 1) }] : [])),
  };
}

/** A public link (S16): one player's report of a match, one replay moment, or a 2D clip (S25). Read-only, no login. */
export default async function SharedPage({ params, searchParams }: Props) {
  const { token } = await params;
  const share = await loadShare(token);
  if (!share) notFound();
  const i18n = await getT();
  const { t, locale } = i18n;
  await prisma.share.update({ where: { id: share.id }, data: { views: { increment: 1 } } });

  const match = share.match;
  const sharedBy = share.user.name ? t("shared.sharedBy", { name: share.user.name }) : t("shared.sharedByAnon");
  const ctx = reportClipContext(match.id, match.map, share.token);
  const scoreline = (
    <span className="font-mono tabular-nums">
      {match.scoreCT}:{match.scoreT}
    </span>
  );

  const film = await sharedFilm(share, t, locale);
  if (film) {
    const { round, notes } = film;
    /** The same moment in the full replay, for who may open the match there; a stranger's page has no trace of it. */
    const canOpen = await mayOpenReplay(match.id);
    return (
      <PublicShell short>
        {/* Header, picture and its buttons fit the window together. */}
        <div className="mx-auto w-full max-w-[var(--film)] space-y-4 [--film:min(720px,max(320px,calc(100dvh-292px)))] has-[[data-notes]]:lg:max-w-[calc(var(--film)+344px)]">
          {/* The film itself says what it is about. */}
          <PageHeader
            title={
              <>
                <span className="sr-only">{t(share.kind === "moment" ? "shared.momentEyebrow" : "clips.sharedEyebrow")}: </span>
                {ctx.mapName} {scoreline}
              </>
            }
            description={
              <>
                {share.kind === "moment" && <>{formatDate(match.date)} · </>}
                {sharedBy}
              </>
            }
          />
          <div className="grid gap-4 lg:auto-cols-[320px] lg:grid-flow-col lg:grid-cols-[minmax(0,var(--film))] lg:items-start lg:gap-6">
            <ClipPlayer
              replayHref={canOpen ? momentReplayPath(match.id, { round, tick: film.opensAt, player: share.steamId }) : undefined}
              clip={{
                matchId: match.id,
                mapName: ctx.mapName,
                mapConfig: ctx.mapConfig,
                round,
                title: film.title,
                subtitle: film.subtitle,
                steamId: share.steamId,
                fileLabel: film.file,
                clip: film.clip,
                share: share.token,
                pins: film.pins,
              }}
            />
            {notes.length > 0 && (
              <section data-notes aria-labelledby="notatki" className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3">
                <h2 id="notatki" className="label-overline mb-2 text-[var(--text-tertiary)]">
                  {t("shared.notes")}
                </h2>
                <ol className="space-y-2">
                  {notes.map((n, i) => (
                    <li key={n.id} className="flex items-start gap-2 text-sm">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-2)] font-mono text-xs font-bold text-[var(--on-accent)]">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1 break-words text-[var(--text-secondary)]">{n.text}</span>
                      <span className="shrink-0 font-mono text-xs text-[var(--text-tertiary)]">{fmtClock(n.clock)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        </div>
      </PublicShell>
    );
  }
  if (share.kind === "clip") notFound();

  // Report link.
  const { tab, s } = await searchParams;
  const report = share.steamId ? await loadReport(prisma, match, [share.steamId]) : null;

  return (
    <PublicShell>
      <p className="mb-2 text-sm text-[var(--text-tertiary)]">
        {t("shared.reportEyebrow")} · <span className="font-mono">{formatDate(match.date)}</span> · {sharedBy}
      </p>
      {report ? (
        <ReportBody
          report={report}
          tab={asReportTab(tab)}
          situation={s ?? null}
          ctx={ctx}
          base={`/s/${share.token}`}
          pickable={false}
          i18n={i18n}
        />
      ) : (
        <EmptyState title={t("shared.noData")} />
      )}
    </PublicShell>
  );
}
