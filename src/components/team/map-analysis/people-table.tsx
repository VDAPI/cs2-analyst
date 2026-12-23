import type { PeopleTable as Table } from "@/lib/team/map-view";
import { ScrollStrip } from "./scroll-strip";

/** Rounds of each player at each position; the stronger the colour, the bigger the share of their rounds. */
export function PeopleTable({ table, side, playerLabel }: { table: Table; side: "CT" | "T"; playerLabel: string }) {
  const color = side === "CT" ? "var(--ct-blue)" : "var(--t-gold)";
  return (
    <ScrollStrip label={playerLabel} active="" className="my-3 mx-3 [scrollbar-width:thin] sm:mx-5">
      <table className="w-full border-separate border-spacing-1 text-sm">
        <thead>
          <tr className="text-xs text-[var(--text-secondary)]">
            <th scope="col" className="sticky left-0 bg-[var(--surface-1)] pr-2 text-left font-medium">
              {playerLabel}
            </th>
            {table.cols.map((c) => (
              <th key={c} scope="col" className="max-w-20 px-0.5 align-bottom font-medium leading-tight">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i}>
              <th scope="row" className="sticky left-0 max-w-28 truncate sm:max-w-32 bg-[var(--surface-1)] pr-2 text-left font-medium text-[var(--text-primary)]">
                {row.name}
                {row.awp && <span className="ml-1.5 font-mono text-xs font-normal text-[var(--text-tertiary)]">AWP</span>}
              </th>
              {row.counts.map((n, j) => (
                <td
                  key={j}
                  // At most half the colour: light digits stay readable on both sides' colours.
                  style={n ? { background: `color-mix(in srgb, ${color} ${Math.round(10 + (n / row.of) * 40)}%, var(--surface-1))` } : undefined}
                  className={`h-8 min-w-9 rounded-sm text-center font-mono tabular-nums ${n && table.rest !== j && n === Math.max(...row.counts) ? "font-semibold text-[var(--text-primary)]" : n ? "text-[var(--text-primary)]" : "text-[var(--text-tertiary)]"}`}
                >
                  {n || "·"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollStrip>
  );
}
