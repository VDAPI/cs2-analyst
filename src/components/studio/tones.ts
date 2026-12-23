import type { InsightTone, Side } from "@/lib/studio/rounds";

export const TONE_VAR: Record<InsightTone, string> = {
  mistake: "var(--mistake)",
  warning: "var(--warning)",
  good: "var(--good)",
};

export const SIDE_VAR: Record<Side, string> = { CT: "var(--ct-blue)", T: "var(--t-gold)" };

/** Sets `--c`, the colour every studio element of one insight uses. */
export function toneStyle(tone: InsightTone): React.CSSProperties {
  return { "--c": TONE_VAR[tone] } as React.CSSProperties;
}
