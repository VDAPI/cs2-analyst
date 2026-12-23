/** One-sided 95%: a coin flip rarely gets called a habit by luck. */
const WILSON_Z = 1.645;

/** Lowest plausible share behind `n` of `of` (Wilson score bound). */
export function wilsonLow(n: number, of: number, z = WILSON_Z): number {
  if (of <= 0) return 0;
  const p = n / of;
  const z2 = z * z;
  return (p + z2 / (2 * of) - z * Math.sqrt((p * (1 - p) + z2 / (4 * of)) / of)) / (1 + z2 / of);
}
