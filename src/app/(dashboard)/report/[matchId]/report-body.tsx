import { Fragment, Suspense } from "react";
import { ClipboardCheck } from "lucide-react";
import Link from "next/link";
import { EmptyState, LinkTabs, buttonVariants } from "@/components/ui";
import type { getT } from "@/lib/i18n/server";
import type { LoadedReport, ReportTab } from "./report-data";
import { ReportHeader, type ReportHeaderProps } from "./report-header";
import { ReportTabStrip } from "./report-tab-strip";
import { AllTab, CoachTab, FixTab, GoodTab, ProTab, RoleTab } from "./report-tabs";
import type { ClipContext } from "./finding-card";

export interface ReportViewer {
  /** The signed-in player, on their own report. */
  userId: string;
  steamId: string | null;
}

/**
 * The report: header, tabs and the open tab. Rendered by the report page and,
 * read-only (`ctx.readOnly`), by /demo and public links. Only the open tab's
 * data is read, so the coach, norms and role never slow the first one down.
 */
export function ReportBody({
  report,
  tab,
  situation = null,
  ctx,
  viewer = null,
  base,
  pickable = true,
  tour = null,
  as,
  i18n,
}: {
  report: LoadedReport;
  tab: ReportTab;
  /** Key of the situation to open at once (`?s=`). */
  situation?: string | null;
  ctx: ClipContext;
  viewer?: ReportViewer | null;
  /** Address of this report without a query. */
  base: string;
  /** Players can be switched (not on a public link, which is about one). */
  pickable?: boolean;
  tour?: ReportHeaderProps["tour"];
  as?: ReportHeaderProps["as"];
  i18n: Awaited<ReturnType<typeof getT>>;
}) {
  const { t, locale } = i18n;
  const { match, player, counts, hasData } = report;
  const own = viewer != null;
  const href = (steamId: string, to: ReportTab) => {
    const q = new URLSearchParams();
    if (pickable) q.set("player", steamId);
    if (to !== "fix") q.set("tab", to);
    return q.size > 0 ? `${base}?${q}` : base;
  };
  const tabs: ReportTab[] = own ? ["fix", "role", "coach", "pro", "good", "all"] : ["fix", "role", "pro", "good", "all"];
  const open = tabs.includes(tab) ? tab : "fix";
  const mapConfig = ctx.mapConfig && { ...ctx.mapConfig, sites: report.sites };
  const props = { report, ctx: { ...ctx, mapConfig }, i18n };

  return (
    <div className="min-w-0 space-y-3">
      {/* The key keeps this fragment: a late chunk of the page then suspends it and not the div,
          which React in Next 15 would hydrate twice from the wrong node (error #418). */}
      <Fragment key="report">
        <ReportHeader
          match={match}
          player={player}
          counts={counts}
          account={viewer?.steamId ?? null}
          hrefOf={pickable ? (steamId) => href(steamId, open) : null}
          own={own}
          tour={hasData && tour ? { ...tour, autoStart: tour.autoStart && open === "fix" && !situation } : null}
          as={as}
          t={t}
          decimals={(n, digits) =>
            n.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits })
          }
        />
        {!hasData ? (
          <EmptyState
            icon={ClipboardCheck}
            title={t("raport.gora.noData.title")}
            description={own ? t("raport.gora.noData.body") : undefined}
            action={
              own ? (
                <Link href="/upload" className={buttonVariants({ variant: "cta" })}>
                  {t("raport.gora.noData.upload")}
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            <ReportTabStrip open={open}>
              <LinkTabs
                label={t("raport.gora.tabs.label")}
                items={tabs.map((x) => ({
                  href: href(player.steamId, x),
                  label: t(`raport.gora.tabs.${x}`),
                  active: x === open,
                  count: x === "all" ? report.report.totals.findings : undefined,
                }))}
              />
            </ReportTabStrip>
            <Suspense key={`${player.steamId}:${open}`} fallback={<div className="h-64 animate-pulse rounded-xl bg-[var(--surface-1)]" />}>
              {open === "fix" && <FixTab {...props} situation={situation} userId={viewer?.userId ?? null} />}
              {open === "role" && <RoleTab {...props} own={own} />}
              {open === "coach" && viewer && <CoachTab {...props} userId={viewer.userId} />}
              {open === "pro" && <ProTab {...props} own={own} />}
              {open === "good" && <GoodTab {...props} />}
              {open === "all" && <AllTab {...props} />}
            </Suspense>
          </>
        )}
      </Fragment>
    </div>
  );
}
