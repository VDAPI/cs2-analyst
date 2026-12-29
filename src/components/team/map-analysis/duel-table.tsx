import Link from "next/link";
import { SIDE_VAR } from "@/components/studio/tones";
import { getT } from "@/lib/i18n/server";
import type { DuelPlayer } from "@/lib/team/map-view";
import { cn } from "@/lib/utils/cn";

const COLS = "grid grid-cols-[minmax(0,1fr)_3rem_3.75rem_3.75rem] items-center gap-2 px-3 sm:gap-3 sm:px-5";
const TONE = { good: "var(--good)", worse: "var(--warning)" };
const win = (w: number, l: number) => (w + l > 0 ? w / (w + l) : 0);

/** Who wins their duels; a row shows only that player's on the list and the map below. */
export async function DuelTable({ players, side, open, note, href }: { players: DuelPlayer[]; /** A line under the table. */ note?: string | null; side: "CT" | "T"; open: string | null; href: (steamId: string | null) => string }) {
  const { t } = await getT();
  const sum = (f: (p: DuelPlayer) => number) => players.reduce((n, p) => n + f(p), 0);
  const mean = win(sum((p) => p.kills), sum((p) => p.deaths));
  const awp = Math.max(...players.map((p) => p.awp));
  return (
    <div role="table" aria-label={t("teamMap.who")} className="pb-1">
      <div role="row" className={cn(COLS, "items-end pb-1 pt-2 text-xs leading-[14px] text-[var(--text-secondary)]")}>
        <span role="columnheader">{t("teamMap.colPlayer")}</span>
        {(["teamMap.colKd", "teamMap.colFirst", "teamMap.colAwp"] as const).map((k) => (
          <span key={k} role="columnheader" className="text-right">
            {t(k)}
          </span>
        ))}
      </div>
      {players.map((p) => (
        <Link
          key={p.steamId}
          role="row"
          href={href(open === p.steamId ? null : p.steamId)}
          scroll={false}
          aria-current={open === p.steamId ? "true" : undefined}
          className={cn(
            COLS,
            "min-h-10 py-1 font-mono text-sm tabular-nums focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11",
            open === p.steamId ? "bg-[var(--accent-muted)] shadow-[inset_3px_0_0_var(--accent)]" : "hover:bg-[var(--surface-2)]"
          )}
        >
          <span role="cell" className="min-w-0">
            <span className="block truncate font-sans text-[15px] font-semibold leading-5 text-[var(--text-primary)]">
              {p.name}
              {p.tone !== "even" && (
                <span className="ml-2 text-xs font-medium" style={{ color: TONE[p.tone] }}>
                  {t(p.tone === "good" ? "teamMap.strong" : "teamMap.weak")}
                </span>
              )}
            </span>
            <span aria-hidden className="relative mt-0.5 block h-1 rounded-full bg-[var(--surface-3)]">
              <span className="block h-full rounded-full" style={{ width: `${Math.round(win(p.kills, p.deaths) * 100)}%`, background: p.tone === "even" ? SIDE_VAR[side] : TONE[p.tone] }} />
              <span className="absolute -inset-y-0.5 w-0.5 bg-[var(--text-primary)] shadow-[0_0_0_1px_var(--surface-1)]" style={{ left: `${(mean * 100).toFixed(1)}%` }} />
            </span>
          </span>
          <span role="cell" className="text-right font-semibold text-[var(--text-primary)]">
            {p.kills}:{p.deaths}
          </span>
          <span role="cell" className="text-right text-[var(--text-primary)]">
            {p.first.join(":")}
          </span>
          <span role="cell" className={cn("text-right", p.awp === awp && awp > 0 ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
            {p.awp > 0 ? `${p.awp}/${p.of}` : "·"}
          </span>
        </Link>
      ))}
      {note && <p className="px-3 pb-1.5 pt-1 text-xs text-[var(--text-secondary)] sm:px-5">{note}</p>}
    </div>
  );
}
