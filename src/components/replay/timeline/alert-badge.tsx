/** The red "!" of a mistake that cost a life. Decorative: the text next to it says what it was. */
export function AlertBadge({ size }: { size: number }) {
  return (
    <span
      aria-hidden
      className="inline-block shrink-0 rounded-full bg-[var(--mistake)] text-center font-mono font-bold text-[var(--on-accent)]"
      style={{ width: size, height: size, lineHeight: `${size}px`, fontSize: Math.round(size * 0.72) }}
    >
      !
    </span>
  );
}
