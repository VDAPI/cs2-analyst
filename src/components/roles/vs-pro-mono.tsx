/** "6 z 10 meczów" with the numbers in Geist Mono, whatever the language puts around them. */
export function MonoNumbers({ text }: { text: string }) {
  return text.split(/(\d+)/).map((part, i) => (i % 2 ? <span key={i} className="font-mono text-[0.95em] tabular-nums">{part}</span> : part));
}
