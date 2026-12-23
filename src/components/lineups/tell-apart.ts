/**
 * What tells rows of one name apart ("Smoke Outside"): the first of their
 * facts no other row of the name shares, else the first two that no other has
 * together. A row that is the only one of its name, or is like another in
 * everything, gets none: its circle still differs.
 */
export function tellApart(rows: ReadonlyArray<{ key: string; name: string; facts: readonly string[] }>): Map<string, string> {
  const byName = new Map<string, Array<(typeof rows)[number]>>();
  for (const r of rows) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);
  const out = new Map<string, string>();
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    for (const r of same) {
      const known = r.facts.flatMap((f, i) => (f ? [i] : []));
      const own = [...known.map((i) => [i]), ...known.flatMap((i) => known.filter((j) => j > i).map((j) => [i, j]))].find((is) => same.every((o) => o === r || is.some((i) => o.facts[i] !== r.facts[i])));
      if (own) out.set(r.key, own.map((i) => r.facts[i]).join(" · "));
    }
  }
  return out;
}
