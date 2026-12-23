import type { Verdict } from "@/lib/roles/vs-pro";
import { cn } from "@/lib/utils/cn";

export interface NormLine {
  key: string;
  label: string;
  you: string;
  /** Null also when the sample is too small to judge: no colour then. */
  verdict: Verdict | null;
  /** The chosen pro's own value (only when comparing with one player). */
  player?: string;
  median: string;
  range: string;
  /** The norm comes from a wider pool than the header says: marked with *. */
  wide: boolean;
  other: string;
  n: number | null;
  /** Has a number of the pros. */
  pro: boolean;
}

export interface NormColumns {
  metric: string;
  /** Absent when the player has too few matches here. */
  you?: string;
  player?: string;
  median: string;
  range: string;
  other: string;
  sample: string;
  /** Which of the two norm columns holds the pros' numbers. */
  proIs: "median" | "other";
}

export const VERDICT_TONE = {
  better: "text-[var(--good)]",
  within: "text-[var(--text-primary)]",
  worse: "text-[var(--mistake)]",
} as const;

const TABLE = "mx-3 w-[calc(100%-1.5rem)] table-fixed border-collapse text-[13px] sm:mx-5 sm:w-[calc(100%-2.5rem)]";
const HEAD = "py-1.5 pl-2 text-right align-bottom text-xs font-normal leading-tight text-[var(--text-secondary)]";
const NUM = "whitespace-nowrap py-1.5 pl-2 text-right align-top font-mono [word-spacing:-0.35em]";

/** Widths shared by the names on top and every table under them, so the columns line up. */
function columnsOf(columns: NormColumns) {
  return [
    { key: "you", label: columns.you, className: "w-[3.75rem] @[60rem]/studio:w-28" },
    { key: "player", label: columns.player, className: "w-[3.75rem] @[60rem]/studio:w-28" },
    { key: "median", label: columns.median, className: "w-[4.25rem] @[60rem]/studio:w-32" },
    { key: "range", label: columns.range, className: "w-[5.25rem] max-sm:hidden @[60rem]/studio:w-32" },
    // One player takes the place of the rank until there is room for both.
    { key: "other", label: columns.other, className: cn("w-[4.25rem] @[60rem]/studio:w-32", columns.player != null && "hidden @[60rem]/studio:table-cell") },
    { key: "sample", label: columns.sample, className: "w-[3.25rem] max-sm:hidden @[60rem]/studio:w-24" },
  ].filter((c): c is { key: string; label: string; className: string } => c.label != null);
}

/** The names of the columns, once above every section and kept in view (the offset cancels the shell's padding); each table repeats them for screen readers. */
export function NormHead({ columns, info }: { columns: NormColumns; info: React.ReactNode }) {
  return (
    <div className="sticky -top-4 z-10 border-b border-[var(--border)] bg-[var(--surface-1)] md:-top-6">
      <table className={TABLE} role="presentation">
        <tbody>
          <tr>
            <td className="py-1.5 align-middle leading-none">{info}</td>
            {columnsOf(columns).map((c) => (
              <td key={c.key} className={cn(HEAD, c.className, "break-words")} aria-hidden>
                {c.label}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** One table of a norms panel. On phones the range sits under the median, so nothing scrolls sideways. */
export function NormRows({
  title,
  label,
  lines,
  columns,
}: {
  title?: string;
  label: string;
  lines: NormLine[];
  columns: NormColumns;
}) {
  const cols = columnsOf(columns);
  const pro = "text-[var(--accent-2)]";
  const cell = (key: string, l: NormLine) => {
    switch (key) {
      case "you":
        return { tone: l.verdict ? VERDICT_TONE[l.verdict] : "text-[var(--text-primary)]", text: l.you };
      case "player":
        return { tone: pro, text: l.player ?? "–" };
      case "median":
        return {
          tone: !l.range ? "text-[var(--text-tertiary)]" : columns.proIs === "median" && columns.player == null ? pro : "text-[var(--text-secondary)]",
          text: (
            <>
              <span className="relative">
                {l.median}
                {l.wide && <span className="absolute left-full text-[var(--text-tertiary)]">*</span>}
              </span>
              {l.range && <span className="block text-xs text-[var(--text-tertiary)] sm:hidden">{l.range}</span>}
            </>
          ),
        };
      case "range":
        return { tone: "text-[var(--text-tertiary)]", text: l.range || "–" };
      case "other":
        return { tone: columns.proIs === "other" ? pro : "text-[var(--text-secondary)]", text: l.other };
      default:
        return { tone: "text-xs leading-5 text-[var(--text-tertiary)]", text: l.n ?? "–" };
    }
  };
  return (
    <>
      {title && <h3 className="px-3 pt-2.5 text-[13px] font-semibold text-[var(--text-secondary)] sm:px-5">{title}</h3>}
      <table className={cn(TABLE, "mb-1")} aria-label={label}>
        <thead>
          <tr>
            <th scope="col" className="p-0">
              <span className="sr-only">{columns.metric}</span>
            </th>
            {cols.map((c) => (
              <th key={c.key} scope="col" className={cn("p-0", c.className)}>
                <span className="sr-only">{c.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.key} className="border-t border-[var(--divider)] first:border-t-0">
              <th scope="row" className="break-words py-1.5 text-left align-top font-sans font-normal text-[var(--text-primary)] hyphens-auto">
                {l.label}
              </th>
              {cols.map((c) => {
                const { tone, text } = cell(c.key, l);
                return (
                  <td key={c.key} className={cn(NUM, c.className, text === "–" ? "text-[var(--text-tertiary)]" : tone)}>
                    {text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
