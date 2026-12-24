import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { EmptyState, PageHeader } from "@/components/ui";
import { ReplayLink } from "@/components/studio";
import { PublicShell } from "@/components/share/public-shell";
import { ClipPlayer } from "@/components/clips/clip-player";
import { LazyFindingClip } from "@/components/replay/finding-clip-lazy";
import { reportClipContext } from "@/lib/findings/player-report";
import { fmtClock } from "@/lib/replay/clock";
import { clockByNote, loadPublicNotes } from "@/lib/replay/notes-load";
import { ownMatchWhere } from "@/lib/sharing/access";
import { MOMENT_CLIP, momentReplayPath } from "@/lib/sharing/share";
import { formatDate } from "@/lib/utils/formatters";
import { ReportBody } from "@/app/(dashboard)/report/[matchId]/report-body";
import { asReportTab, loadReport } from "@/app/(dashboard)/report/[matchId]/report-data";
import { resolveLocale } from "@/lib/i18n/config";
import { createT } from "@/lib/i18n/translate";
import { clipText, linkText, loadShare, shareClock } from "./share-data";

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

/** A public link (S16): one player's report of a match, one replay moment, or a 2D clip (S25). Read-only, no login. */
export default async function SharedPage({ params, searchParams }: Props) {
  const { token } = await params;
  const share = await loadShare(token);
  if (!share) notFound();
  const i18n = await getT();
  const { t, locale } = i18n;
  await prisma.share.update({ where: { id: share.id }, data: { views: { increment: 1 } } });

  const match = share.match;
  const nameOf = new Map(match.players.map((p) => [p.steamId, p.name]));
  const player = share.steamId ? nameOf.get(share.steamId) ?? null : null;
  const sharedBy = share.user.name ? t("shared.sharedBy", { name: share.user.name }) : t("shared.sharedByAnon");
  const ctx = reportClipContext(match.id, match.map, share.token);
  const scoreline = (
    <span className="font-mono tabular-nums">
      {match.scoreCT}:{match.scoreT}
    </span>
  );

  /** The same moment in the full replay, for who may open the match there; a stranger's page has no trace of it. */
  const canOpen = share.kind !== "report" && (await mayOpenReplay(match.id));
  const { clip } = share;
  if (share.kind === "clip") {
    if (!clip || share.roundNumber == null) notFound();
    const round = share.roundNumber;
    const text = await clipText(t, locale, share, clip);
    const mistake = clip.kind === "finding";
    const where = t("shared.momentTitle", { map: ctx.mapName, round });
    return (
      <PublicShell short>
        {/* Header, picture and its buttons fit the window together. */}
        <div className="mx-auto w-full max-w-[min(720px,max(320px,calc(100dvh-240px)))] space-y-4">
          {/* The film says what it is about; a mistake's clip has no words on it. */}
          <PageHeader
            title={
              <>
                <span className="sr-only">{t("clips.sharedEyebrow")}: </span>
                {mistake ? text.title : <>{ctx.mapName} {scoreline}</>}
              </>
            }
            description={
              <>
                {mistake && (
                  <>
                    {where} · {scoreline}
                    {player && <> · {player}</>} ·{" "}
                  </>
                )}
                {sharedBy}
              </>
            }
            actions={canOpen && mistake && <ReplayLink target={{ matchId: match.id, round, tick: clip.focus, player: share.steamId ?? undefined }} time={await shareClock(share, clip.focus)} />}
          />
          {mistake ? (
            <>
              <LazyFindingClip
                matchId={match.id}
                mapName={ctx.mapName}
                mapConfig={ctx.mapConfig}
                roundNumber={round}
                tick={clip.focus}
                steamId={share.steamId ?? ""}
                targetSteamId={clip.target ?? null}
                severity={clip.severity ?? "low"}
                clip={{ before: 0, after: 0 }}
                range={{ from: clip.from, to: clip.to }}
                share={share.token}
                autoLoad
                label={`${text.title}, ${where}, ${await shareClock(share, clip.focus)}`}
                exportInfo={{
                  title: text.title,
                  subtitle: text.subtitle,
                  map: ctx.mapName,
                  round,
                }}
              />
              <p className="text-xs text-[var(--text-tertiary)]">{t("clips.sharedHint")}</p>
            </>
          ) : (
            <ClipPlayer
              replayHref={canOpen ? momentReplayPath(match.id, { round, tick: clip.from, player: share.steamId }) : undefined}
              clip={{
                matchId: match.id,
                mapName: ctx.mapName,
                mapConfig: ctx.mapConfig,
                round,
                title: text.title,
                subtitle: text.subtitle,
                steamId: share.steamId,
                fileLabel: text.file,
                clip,
                share: share.token,
              }}
            />
          )}
        </div>
      </PublicShell>
    );
  }

  if (share.kind === "moment" && share.roundNumber != null && share.tick != null) {
    const round = share.roundNumber;
    // The link author's notes inside the clip, never teammates'.
    const [notes, clocks] = await Promise.all([
      loadPublicNotes(prisma, match.id, share.userId, { round, tick: share.tick }),
      clockByNote(prisma, match.id, [{ id: "moment", roundNumber: round, tick: share.tick }]),
    ]);
    const at = fmtClock(clocks.get("moment") ?? 0);
    return (
      <PublicShell short>
        <PageHeader
          eyebrow={<>{t("shared.momentEyebrow")}</>}
          title={t("shared.momentTitle", { map: ctx.mapName, round })}
          description={
            <>
              {scoreline} · <span className="font-mono">{formatDate(match.date)}</span>
              {player && <> · {t("shared.player", { name: player })}</>} · {sharedBy}
            </>
          }
          actions={canOpen && <ReplayLink target={{ matchId: match.id, round, tick: share.tick, player: share.steamId ?? undefined }} time={at} />}
        />
        <div className="grid gap-4 lg:grid-cols-[minmax(0,640px)_minmax(240px,1fr)] lg:items-start">
          <LazyFindingClip
            matchId={match.id}
            mapName={ctx.mapName}
            mapConfig={ctx.mapConfig}
            roundNumber={round}
            tick={share.tick}
            steamId={share.steamId ?? ""}
            targetSteamId={null}
            severity="low"
            clip={MOMENT_CLIP}
            share={share.token}
            marker={false}
            notes={notes.flatMap((n, i) => (n.pin ? [{ ...n.pin, tick: n.tick, label: String(i + 1) }] : []))}
            autoLoad
            label={`${t("shared.momentTitle", { map: ctx.mapName, round })}, ${at}`}
          />
          <section aria-labelledby="notatki" className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3">
            <h2 id="notatki" className="label-overline mb-2 text-[var(--text-tertiary)]">
              {t("shared.notes")}
            </h2>
            {notes.length === 0 ? (
              <p className="text-sm text-[var(--text-tertiary)]">{t("shared.noNotes")}</p>
            ) : (
              <ol className="space-y-2">
                {notes.map((n, i) => (
                  <li key={n.id} className="flex items-start gap-2 text-sm">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-2)] font-mono text-xs font-bold text-[var(--on-accent)]">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 break-words text-[var(--text-secondary)]">{n.text}</span>
                    <span className="shrink-0 font-mono text-xs text-[var(--text-tertiary)]">
                      {fmtClock(n.clock)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-3 flex items-center gap-1.5 text-xs text-[var(--text-tertiary)]">
              <MapPin className="h-3.5 w-3.5" aria-hidden />
              <span className="font-mono">R{round} · {at}</span>
            </p>
          </section>
        </div>
      </PublicShell>
    );
  }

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
