/** Order of the list and of "Obejrzyj po kolei". Pure. */
interface Ordered {
  id: string;
  roundNumber: number;
  tick: number;
  createdAt: string;
  seen: boolean;
}

export function orderNotes<T extends Ordered>(notes: T[]): T[] {
  return [...notes].sort((a, b) => a.roundNumber - b.roundNumber || a.tick - b.tick || a.createdAt.localeCompare(b.createdAt));
}

/** The moment after (1) or before (-1) `activeId`; with none open, the first one not watched yet. */
export function nextStep<T extends Ordered>(ordered: T[], activeId: string | null, dir: 1 | -1): T | null {
  const i = ordered.findIndex((n) => n.id === activeId);
  if (i < 0) return ordered.find((n) => !n.seen) ?? ordered[0] ?? null;
  return ordered[i + dir] ?? null;
}
