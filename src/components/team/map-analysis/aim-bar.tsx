import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import type { Aims } from "@/lib/team/map-view";
import { cn } from "@/lib/utils/cn";

const PARTS = ["A", "B", "none"] as const;

/**
 * Where a T side goes and whether it works, as one bar split A / B / neither.
 * A part is a filter of the list under it; the open one opens everything back.
 */
export async function AimBar({ aims, open, href }: { aims: Aims; open: (typeof PARTS)[number] | null; href: (site: (typeof PARTS)[number] | null) => string }) {
  const { t } = await getT();
  const all = aims.A.n + aims.B.n + aims.none.n;
  const most = Math.max(aims.A.n, aims.B.n);
  if (all === 0) return null;
  return (
    <nav aria-label={t("teamMap.aims")} className="flex gap-px border-b border-[var(--border)] bg-[var(--border)]">
      {PARTS.filter((k) => aims[k].n > 0).map((k) => {
        const { n, won, full } = aims[k];
        const main = k !== "none" && n === most;
        return (
          <Link
            key={k}
            href={href(open === k ? null : k)}
            scroll={false}
            aria-current={open === k ? "true" : undefined}
            // The side they take most is the filled one; a sliver still has room for its numbers.
            style={{ flex: `${n} 1 ${k === "none" ? "6.25rem" : "5.5rem"}` }}
            className={cn(
              "min-w-0 px-3 py-2.5 focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:first:pl-5",
              main ? "bg-[color-mix(in_srgb,var(--t-gold)_22%,var(--surface-1))]" : "bg-[var(--surface-1)] hover:bg-[var(--surface-2)]",
              open === k && "shadow-[inset_0_-3px_0_var(--accent)]",
              open && open !== k && "opacity-60"
            )}
          >
            <span className="flex items-baseline gap-2 whitespace-nowrap">
              {k !== "none" && <b className="font-display text-xl font-semibold leading-6 text-[var(--text-primary)]">{k}</b>}
              <b className={cn("font-mono text-xl font-semibold leading-6 tabular-nums", k === "none" ? "text-[var(--text-secondary)]" : "text-[var(--t-gold)]")}>
                {n}/{all}
              </b>
            </span>
            <span className="block truncate text-[13px] leading-4 text-[var(--text-primary)]">
              {k === "none" ? t("teamMap.aimNone") : t("teamMap.aimWon", { n: `${won}/${n}` })}
            </span>
            {k !== "none" && full.n > 0 && full.n < n && (
              <span className="block truncate text-xs leading-4 text-[var(--text-secondary)]">
                {t("teamMap.worth_full")} {full.won}/{full.n}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
