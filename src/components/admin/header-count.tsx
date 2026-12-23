/** The one big number of an admin screen, for `StudioHeader`'s `center`. */
export function HeaderCount({
  n,
  label,
  hint,
  tone,
}: {
  n: number;
  label: string;
  hint?: React.ReactNode;
  tone?: "good" | "mistake";
}) {
  const color = tone === "good" ? "text-[var(--good)]" : tone === "mistake" ? "text-[var(--mistake)]" : "text-[var(--text-primary)]";
  return (
    <p className="flex items-center gap-3">
      <span className={`font-mono text-[40px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[46px] ${color}`}>{n}</span>
      <span className="leading-tight">
        <b className="block font-display text-base font-semibold sm:text-lg">{label}</b>
        {hint && <span className="text-[13px] text-[var(--text-secondary)]">{hint}</span>}
      </span>
    </p>
  );
}
