import Link from "next/link";
import { ArrowRight, Loader2, Upload } from "lucide-react";
import type { TFunction } from "@/lib/i18n/translate";
import type { RivalRow } from "@/lib/team/rival-list";
import { cn } from "@/lib/utils/cn";
import { formatShortDate } from "@/lib/utils/formatters";
import { mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { buttonVariants } from "@/components/ui";

const LINE = "flex min-h-14 flex-wrap items-center gap-x-5 gap-y-2 border-b border-[var(--border)] px-3 py-2.5 sm:px-5";
const CTA = cn(buttonVariants({ variant: "cta" }), "h-9 whitespace-nowrap px-4 max-sm:w-full sm:ml-auto pointer-coarse:h-11");

/** The week's first job: the rival to get ready for, one click from their prep sheet. */
export function NextRival({ t, teamId, found, canManage }: { t: TFunction; teamId: string; found: { rival: RivalRow; next: boolean } | null; canManage: boolean }) {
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
  const met = rival.lastMeeting;
  return (
    <section aria-label={t(next ? "teamOverview.prepare" : "teamOverview.lastRival")} className={LINE}>
      <div className="min-w-0">
        <p className="text-xs text-[var(--text-secondary)]">{t(next ? "teamOverview.prepare" : "teamOverview.lastRival")}</p>
        <h2 className="truncate font-display text-xl font-bold leading-tight">{rival.name}</h2>
      </div>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {rival.maps.map((m) => (
          <li key={m.map} className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mapThumbUrl(m.map)} alt="" className="h-7 w-7 object-contain" />
            {mapDisplayName(m.map)}
            <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{m.demos}</span>
          </li>
        ))}
        {rival.busy > 0 && (
          <li className="inline-flex items-center gap-1 text-[13px] text-[var(--accent-hover)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
            {t("teamOverview.busy")}
          </li>
        )}
      </ul>
      <p className="text-[13px] text-[var(--text-secondary)]">
        {met ? (
          <>
            {t("teamOverview.met")}{" "}
            <span className={cn("ml-1 font-mono text-base font-semibold tabular-nums", met.us > met.them ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
              {met.us}:{met.them}
            </span>{" "}
            <span className="ml-1 font-mono tabular-nums text-[var(--text-tertiary)]">{formatShortDate(met.date)}</span>
          </>
        ) : (
          t("teamOverview.neverMet")
        )}
      </p>
      <Link href={`/team/${teamId}/rivals/${rival.id}`} className={CTA}>
        {t("teamOverview.openSheet")}
        <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  );
}
