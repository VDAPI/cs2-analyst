import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { reportClipContext } from "@/lib/findings/player-report";
import { getT } from "@/lib/i18n/server";
import { ReportBody } from "./report-body";
import { REPORT_MATCH_SELECT, asReportTab, loadReport } from "./report-data";

interface Props {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ player?: string; tab?: string; s?: string }>;
}

export default async function ReportPage({ params, searchParams }: Props) {
  const [{ matchId }, { player, tab, s }, session] = await Promise.all([params, searchParams, getServerSession(authOptions)]);
  if (!session?.user?.id) notFound();
  const { id: userId, steamId } = session.user;

  const [match, user] = await Promise.all([
    prisma.match.findFirst({ where: { id: matchId, upload: { userId } }, select: REPORT_MATCH_SELECT }),
    prisma.user.findUnique({ where: { id: userId }, select: { reportTourAt: true } }),
  ]);
  if (!match) notFound();
  const [report, i18n] = await Promise.all([loadReport(prisma, match, [player, steamId]), getT()]);
  if (!report) notFound();

  return (
    <ReportBody
      report={report}
      tab={asReportTab(tab)}
      situation={s ?? null}
      ctx={reportClipContext(match.id, match.map)}
      viewer={{ userId, steamId: steamId ?? null }}
      base={`/report/${match.id}`}
      // The guide opens by itself until the player finishes or skips it once.
      tour={{ context: "app", autoStart: user?.reportTourAt == null, persist: true }}
      i18n={i18n}
    />
  );
}
