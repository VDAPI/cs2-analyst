import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SIDE_VAR } from "@/components/studio/tones";

export interface RivalInsightView {
  /** "7/9" and what it counts. */
  value: string;
  unit: string;
  title: string;
  /** The number behind it, or our answer to it. */
  detail: string | null;
  answer: string | null;
  side: "CT" | "T" | null;
  href: string;
}

/** The one thing to know about the next rival; opens the map it was seen on. */
export function RivalInsight({ view: v }: { view: RivalInsightView }) {
  return (
    <Link
      href={v.href}
      className="flex min-w-0 items-center gap-3.5 rounded-md focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none sm:flex-1 sm:border-l sm:border-[var(--border)] sm:pl-6 max-sm:w-full"
    >
      <span className="shrink-0">
        <b className="block font-mono text-[34px] font-semibold leading-none tracking-[-0.05em] tabular-nums" style={{ color: v.side ? SIDE_VAR[v.side] : undefined }}>
          {v.value}
        </b>
        <span className="mt-1 block text-xs leading-none text-[var(--text-secondary)]">{v.unit}</span>
      </span>
      <span className="min-w-0">
        <span className="block font-display text-lg font-semibold leading-tight">{v.title}</span>
        {v.detail && <span className="mt-0.5 block text-sm text-[var(--text-secondary)]">{v.detail}</span>}
        {v.answer && (
          <b className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold">
            <ArrowRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
            {v.answer}
          </b>
        )}
      </span>
    </Link>
  );
}
