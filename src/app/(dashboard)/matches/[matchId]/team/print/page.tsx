import Link from "next/link";
import { notFound } from "next/navigation";
import { getT } from "@/lib/i18n/server";
import { BUY_KEY, namesFromReport, reportLanes, roundText, thrownText } from "@/lib/team/breakdown-text";
import { matchView } from "@/lib/team/match-view";
import { formatDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { buttonVariants } from "@/components/ui";
import { MatchScore, Studio, StudioHeader } from "@/components/studio";
import { PrintButton } from "@/components/team/print-button";
import { loadTeamMatch } from "../load";

export const metadata = { title: "Mecz drużyny — CS2 Analyst" };

interface Props {
  params: Promise<{ matchId: string }>;
  searchParams: Promise<{ side?: string }>;
}

/** The app shell scrolls inside a fixed-height frame; on paper everything has to flow and be dark on white. */
const PAPER = `@media print {
  @page { margin: 12mm }
  aside, main ~ *, div:has(> main) > :not(main), [data-screen-only] { display: none !important }
  html, body, div:has(main), main { display: block !important; height: auto !important; overflow: visible !important; background: white !important }
  main { padding: 0 !important }
  main > div > div { margin: 0 !important }
  main * { color: black !important; background: none !important; border-color: silver !important }
}`;

/** Every round written out (who went where, each grenade), for paper or a PDF. */
export default async function MatchTeamPrintPage({ params, searchParams }: Props) {
  const [{ matchId }, query, { t }] = await Promise.all([params, searchParams, getT()]);
  const data = await loadTeamMatch(matchId, query.side, t);
  if (!data?.report) notFound();
  const { match, report, side, score, whose } = data;
  const map = reportLanes(report);
  const nameOf = namesFromReport(report);
  const view = matchView(t, report, { tickRate: match.tickRate, whose });
  const team = (s: "CT" | "T") => data.lineups.find((l) => l.side === s)!.name;

  return (
    <Studio>
      <style>{PAPER}</style>
      <StudioHeader
        title={mapDisplayName(match.map)}
        center={<MatchScore us={team(side)} them={team(side === "CT" ? "T" : "CT")} usScore={score[0]} themScore={score[1]} />}
        meta={<span className="font-mono tabular-nums">{formatDate(match.date)}</span>}
      />
      <div data-screen-only className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2 sm:px-5">
        <Link href={`/matches/${matchId}/team?side=${side}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          {t("teamMatch.backToView")}
        </Link>
        <PrintButton label={t("teamMatch.print")} />
      </div>
      {view.why.length + view.whyRest.length > 0 && (
        <ul className="grid gap-x-8 gap-y-1 border-b border-[var(--border)] px-3 py-4 text-sm sm:grid-cols-2 sm:px-5">
          {view.why.map((w) => (
            <li key={w.nr} className="flex flex-wrap gap-x-2">
              <b className="font-mono tabular-nums">{w.value}</b>
              <span className="font-semibold">{w.title}</span>
              <span className="font-mono text-[var(--text-secondary)]">{w.rounds.map((n) => `R${n}`).join(" ")}</span>
            </li>
          ))}
          {view.whyRest.length > 0 && (
            <li className="flex flex-wrap gap-x-2">
              <span className="font-semibold">{t("teamMatch.rest")}</span>
              <span className="text-[var(--text-secondary)]">{view.whyRest.map((r) => `R${r.round} ${r.label}`).join(" · ")}</span>
            </li>
          )}
        </ul>
      )}
      <ol className="divide-y divide-[var(--border)]">
        {report.rounds.map((r, i) => {
          const text = roundText(t, map, r, nameOf);
          return (
            <li key={r.round} className="grid break-inside-avoid grid-cols-[48px_minmax(0,1fr)] gap-x-3 px-3 py-3 text-sm sm:grid-cols-[48px_minmax(0,1fr)_minmax(0,1.2fr)] sm:px-5">
              <span className="font-mono tabular-nums">
                <b>R{r.round}</b>
                <span className="block text-[var(--text-secondary)]">{r.score.join(":")}</span>
              </span>
              <div className="min-w-0">
                <p>
                  <b className="font-semibold">
                    {r.side} · {view.rounds[i].name}
                  </b>{" "}
                  <span className="text-[var(--text-secondary)]">
                    {view.rounds[i].name === t(BUY_KEY[r.buy]) ? "" : `${t(BUY_KEY[r.buy])} · `}
                    {r.won ? t("teamDemo.won") : view.rounds[i].why}
                  </span>
                </p>
                <p className="text-[var(--text-secondary)]">{[...text.groups, text.outcome].filter(Boolean).join(" · ")}</p>
              </div>
              <p className="col-start-2 min-w-0 text-[13px] leading-snug text-[var(--text-secondary)] sm:col-start-3">{thrownText(t, map, r, nameOf)}</p>
            </li>
          );
        })}
      </ol>
    </Studio>
  );
}
