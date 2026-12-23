import Link from "next/link";
import { Archive, Play } from "lucide-react";
import { Badge, buttonVariants } from "@/components/ui";
import { Panel, PanelGroup, Studio } from "@/components/studio";
import { MapThumb, ResultBadge, SourceBadge, resultColor } from "@/components/match";
import { getT } from "@/lib/i18n/server";
import type { MatchList as MatchListData, MatchRow, QueueItem } from "@/lib/library";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { matchesHref, rowDate } from "./format";
import { PendingPanel } from "./pending-rows";
import { MATCH_COLUMNS, ROW } from "./row-grid";
import { RowMenu } from "./row-menu";

/** The one list of /matches: uploads on their way on top, analysed matches under them. */
export async function MatchList({
  list,
  pending,
  map,
  keptLimit,
}: {
  list: MatchListData;
  pending: QueueItem[];
  map?: string;
  /** "3" or "∞", for the message when "keep demo" is refused. */
  keptLimit: string;
}) {
  const { t } = await getT();
  return (
    <div className="space-y-3">
      <Studio inset>
        <PanelGroup panels={["mecze.wtoku", "mecze.lista"]}>
          <PendingPanel initialItems={pending} />
          {(list.rows.length > 0 || map) && (
            <Panel id="mecze.lista" title={t("matchList.listTitle")} summary={list.summary.total}>
              {list.rows.length > 0 && (
                <div
                  aria-hidden
                  className={cn("hidden h-9 items-center gap-x-3.5 border-b border-[var(--divider)] pl-3.5 pr-2 text-right text-xs text-[var(--text-tertiary)] md:grid", MATCH_COLUMNS)}
                >
                  <span className="col-start-3">{t("matchList.score")}</span>
                  <span className="first-letter:uppercase">{t("matchList.rating")}</span>
                  <span>{t("matchList.adr")}</span>
                </div>
              )}
              <ul>
                {list.rows.map((row) => (
                  <Row key={row.matchId} row={row} keptLimit={keptLimit} />
                ))}
                {list.rows.length === 0 && (
                  <li className="flex flex-wrap items-center justify-center gap-x-3 p-6 text-sm text-[var(--text-secondary)]">
                    {t("matchList.noneOnMap")}
                    <Link href="/matches" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                      {t("matchList.allMaps")}
                    </Link>
                  </li>
                )}
              </ul>
            </Panel>
          )}
        </PanelGroup>
      </Studio>
      {list.pages > 1 && <Pages page={list.page} pages={list.pages} map={map} />}
    </div>
  );
}

async function Row({ row, keptLimit }: { row: MatchRow; keptLimit: string }) {
  const { t, locale } = await getT();
  const map = mapDisplayName(row.map);
  const [own, other] = row.score;
  const date = rowDate(row.date, locale);
  const rating = row.rating?.toFixed(2) ?? "–";
  const kept = row.demo === "kept" && (
    <span role="img" aria-label={t("matchList.demoKept")} title={t("matchList.demoKept")} className="inline-flex shrink-0 text-[var(--text-tertiary)]">
      <Archive className="h-3.5 w-3.5" aria-hidden />
    </span>
  );

  return (
    <li
      data-testid="match-row"
      className={cn(ROW, MATCH_COLUMNS, "transition-colors hover:bg-[var(--surface-2)]")}
    >
      <MapThumb map={row.map} className="h-10 w-10 ![filter:brightness(1.15)]" />

      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5 md:gap-2">
          {/* The link covers the whole row; the buttons on the right sit above it. */}
          <Link
            href={`/report/${row.matchId}`}
            aria-label={`${t("matchList.report")}: ${map} ${own}:${other}, ${date}`}
            className="min-w-0 truncate font-display text-[15px] font-semibold text-[var(--text-primary)] outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]"
          >
            {map}
          </Link>
          {row.result && <ResultBadge result={row.result} />}
          <SourceBadge source={row.source} />
          {row.ace && (
            <Badge variant="default" className="min-w-0 max-md:hidden" title={t("matchList.round", { n: row.ace.round })}>
              <span className="truncate">
                {row.ace.own ? t("matchList.yourAce") : t("matchList.ace", { name: row.ace.name })}
              </span>
            </Badge>
          )}
          {!row.replayStored && (
            <Badge variant="warning" className="min-w-0 max-md:hidden">
              <span className="truncate">{t("matchList.noReplay")}</span>
            </Badge>
          )}
          <span className="inline-flex max-md:hidden">{kept}</span>
        </div>
        <p className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs text-[var(--text-tertiary)]">
          <span className="truncate">
            {date}
            {row.rating !== null && (
              <span className="md:hidden">
                {" "}
                · {t("matchList.rating")} <span className="font-mono tabular-nums text-[var(--text-secondary)]">{rating}</span>
              </span>
            )}
          </span>
          <span className="inline-flex md:hidden">{kept}</span>
        </p>
      </div>

      <p
        title={t(row.result ? "matchList.scoreOwn" : "matchList.scoreSides")}
        className="text-right font-mono text-sm font-semibold tabular-nums"
        style={{ color: row.result ? resultColor(row.result) : "var(--text-secondary)" }}
      >
        {own}:{other}
      </p>
      <p className="text-right font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)] max-md:hidden">
        <span className="sr-only">{t("matchList.rating")} </span>
        {rating}
      </p>
      <p className="text-right font-mono text-sm tabular-nums text-[var(--text-secondary)] max-md:hidden">
        <span className="sr-only">{t("matchList.adr")} </span>
        {row.adr?.toFixed(1) ?? "–"}
      </p>

      <div className="flex items-center justify-end gap-1.5">
        {/* The row itself is the report link for keyboards and screen readers. */}
        <Link
          href={`/report/${row.matchId}`}
          tabIndex={-1}
          aria-hidden
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "relative z-[1] h-9 text-[13px] text-[var(--text-primary)] max-md:hidden")}
        >
          {t("matchList.report")}
        </Link>
        <Link
          href={`/replay/${row.matchId}`}
          prefetch={false}
          aria-label={`${t("matchList.replay")}: ${map} ${own}:${other}, ${date}`}
          title={t("matchList.replay")}
          className={cn(buttonVariants({ variant: "secondary", size: "icon" }), "relative z-[1] shrink-0 max-md:hidden")}
        >
          <Play className="h-4 w-4" aria-hidden />
        </Link>
        <RowMenu row={row} keptLimit={keptLimit} />
      </div>
    </li>
  );
}

async function Pages({ page, pages, map }: { page: number; pages: number; map?: string }) {
  const { t } = await getT();
  const link = (to: number, label: string) =>
    to < 1 || to > pages ? (
      <span aria-disabled className={cn(buttonVariants({ variant: "secondary" }), "h-9 opacity-40")}>
        {label}
      </span>
    ) : (
      <Link href={matchesHref({ map, page: to })} className={cn(buttonVariants({ variant: "secondary" }), "h-9")}>
        {label}
      </Link>
    );
  return (
    <nav aria-label={t("matchList.pages")} className="flex items-center justify-center gap-3">
      {link(page - 1, t("matchList.prev"))}
      <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">
        {page} / {pages}
      </span>
      {link(page + 1, t("matchList.next"))}
    </nav>
  );
}
