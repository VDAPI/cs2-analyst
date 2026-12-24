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

type Row<T, S> = { note: T; sketch?: undefined } | { note?: undefined; sketch: S };

/** The list with the unsaved sketches, each before the first later note. */
export function withSketches<T extends Ordered, S extends { round: number; tick: number }>(notes: T[], sketches: S[]): Row<T, S>[] {
  const waiting = [...sketches].sort((a, b) => a.round - b.round || a.tick - b.tick);
  const rows: Row<T, S>[] = [];
  for (const note of notes) {
    while (waiting[0] && (waiting[0].round < note.roundNumber || (waiting[0].round === note.roundNumber && waiting[0].tick < note.tick))) {
      rows.push({ sketch: waiting.shift() as S });
    }
    rows.push({ note });
  }
  return [...rows, ...waiting.map((sketch) => ({ sketch }))];
}
