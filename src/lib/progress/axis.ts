/**
 * The value range of a small line chart, one rule for every chart of a metric:
 * at least a quarter of the goal (or of the highest value without one), so
 * ratings of 1.00–1.03 stay a nearly flat line. Dependency-free: client charts
 * import it. Covered by `npm run test:progress`.
 */
export function axisRange(values: number[], target: number | null = null): [number, number] {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const extra = Math.max(0, Math.abs(target ?? hi) * 0.25 - (hi - lo)) / 2;
  return [lo - extra, hi + extra];
}
