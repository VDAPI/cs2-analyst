import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Loader2, Upload } from "lucide-react";
import type { TFunction } from "@/lib/i18n/translate";
import type { RivalListRow } from "@/lib/team/rival-list";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { buttonVariants } from "@/components/ui";

const LINE = "flex min-h-14 flex-wrap items-center gap-x-6 gap-y-3 border-b border-[var(--border)] px-3 py-3 sm:px-5";
const CTA = cn(buttonVariants({ variant: "cta" }), "h-10 whitespace-nowrap px-4 max-sm:w-full sm:ml-auto pointer-coarse:h-11");

/** The week's first job: the rival to get ready for, the one thing to know about them, their prep sheet. `insight` loads on its own: it may have to read their demos first. */
export function NextRival({ t, teamId, found, canManage, insight }: { t: TFunction; teamId: string; found: { rival: RivalListRow; next: boolean } | null; canManage: boolean; insight: React.ReactNode | null }) {
  if (!found) {
    if (!canManage) return null;
    return (
      <div className={LINE}>
        <span className="font-display text-lg font-semibold">{t("teamOverview.noRival")}</span>
        <Link href={`/team/${teamId}/rivals`} className={CTA}>
          <Upload className="h-4 w-4" aria-hidden />
          {t("teamOverview.dropRival")}
        </Link>
      </div>
    );
  }
  const { rival, next } = found;
  const { won, lost, drawn } = rival.record;
  const met = rival.lastMeeting;
  const sheet = `/team/${teamId}/rivals/${rival.id}`;
  const noDemos = rival.demos === 0 && rival.busy === 0;
  return (
    <section aria-label={t(next ? "teamOverview.prepare" : "teamOverview.lastRival")} className={LINE}>
      <div className="min-w-0 max-sm:flex max-sm:w-full max-sm:items-end max-sm:justify-between max-sm:gap-3">
        <div className="min-w-0">
          <p className="text-xs text-[var(--text-secondary)]">{t(next ? "teamOverview.prepare" : "teamOverview.lastRival")}</p>
          <h2 className="truncate font-display text-2xl font-bold leading-tight">{rival.name}</h2>
        </div>
        <ul className="flex flex-wrap items-center gap-x-3 sm:mt-1">
          {rival.maps.slice(0, 3).map((m) => (
            <li key={m.map}>
              <Link
                href={`${sheet}?map=${m.map}`}
                className="inline-flex items-center rounded text-sm font-semibold text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11"
              >
                {mapDisplayName(m.map)}
              </Link>
            </li>
          ))}
          {rival.busy > 0 && (
            <li className="inline-flex items-center gap-1 text-[13px] text-[var(--text-secondary)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)] motion-reduce:animate-none" aria-hidden />
              {t("teamOverview.busy")}
            </li>
          )}
        </ul>
      </div>
      {insight && <Suspense fallback={<span aria-hidden className="h-[58px] w-80 max-w-full rounded-md bg-[var(--surface-2)] max-sm:w-full" />}>{insight}</Suspense>}
      {met && (
        <p className="text-[13px] text-[var(--text-secondary)]">
          {t("teamOverview.met")}
          <b className={cn("ml-1.5 font-mono text-base font-semibold tabular-nums", won > lost ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
            {won}–{lost}
            {drawn > 0 && `–${drawn}`}
          </b>
        </p>
      )}
      <Link href={sheet} className={CTA}>
        {t(noDemos && canManage ? "teamOverview.dropRival" : "teamOverview.openSheet")}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  );
}
