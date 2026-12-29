import type { PeopleTable as Table } from "@/lib/team/map-view";
import { ScrollStrip } from "./scroll-strip";

/** Characters that fit on a phone's line of places, a place's number and padding counted as four. */
const LINE_CHARS = 42;

/** A player's two or three main places by name, everything else as one number: a name is never cut. */
function mainSpots(table: Table, counts: number[], other: string): Array<{ spot: string; n: number; rest?: boolean }> {
  const named = counts.flatMap((n, j) => (n > 0 && j !== table.rest ? [{ n, spot: table.cols[j] }] : [])).sort((a, b) => b.n - a.n);
  const all = counts.reduce((a, b) => a + b, 0);
  let room = LINE_CHARS - other.length - 4;
  const main = named.slice(0, 3).filter((x, i) => (room -= x.spot.length + 4) >= 0 || i === 0);
  const left = all - main.reduce((sum, x) => sum + x.n, 0);
  return left > 0 ? [...main, { spot: other, n: left, rest: true }] : main;
}

/** Rounds of each player at each position; the stronger the colour, the bigger the share of their rounds. */
export function PeopleTable({ table, side, playerLabel, other }: { table: Table; side: "CT" | "T"; playerLabel: string; /** "inne": places too rare for a name of their own. */ other: string }) {
  const color = side === "CT" ? "var(--ct-blue)" : "var(--t-gold)";
  return (
    <>
    {/* A phone has no room for seven columns: every player's own places instead, most used first. */}
    <dl className="flex flex-col gap-2.5 px-3 py-3 sm:hidden">
      {table.rows.map((row, i) => {
        const spots = mainSpots(table, row.counts, other);
        return (
          <div key={i}>
            <dt className="text-sm font-semibold text-[var(--text-primary)]">
              {row.name}
              {row.awp && <span className="ml-1.5 font-mono text-xs font-normal text-[var(--text-secondary)]">AWP</span>}
            </dt>
            <dd className="mt-1 flex gap-0.5">
              {spots.map(({ n, spot, rest }) => (
                <span key={spot} style={{ flexGrow: n * 24, background: `color-mix(in srgb, ${rest ? "var(--text-tertiary)" : color} ${Math.round(10 + (n / row.of) * 40)}%, var(--surface-1))` }} className="flex h-7 shrink-0 basis-auto items-center gap-1 whitespace-nowrap rounded-sm px-1.5 text-xs text-[var(--text-primary)]">
                  {rest && spot}
                  <b className="font-mono tabular-nums">{n}</b>
                  {!rest && spot}
                </span>
              ))}
            </dd>
          </div>
        );
      })}
    </dl>
    <ScrollStrip label={playerLabel} active="" className="my-3 mx-3 [scrollbar-width:thin] max-sm:hidden sm:mx-5">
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
    </>
  );
}
