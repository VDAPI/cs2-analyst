/**
 * Collapsible panels (style A, docs/zespol/styl/STYL.md). Which panels are shut
 * is kept in a cookie, so the server renders the page the way the viewer left
 * it and nothing jumps after hydration.
 */
export const PANELS_COOKIE = "cs2a-panels";

/** Panel ids are "<screen>.<section>", e.g. "report.rounds". */
const PANEL_ID = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;
/** Keeps the cookie well under the 4 KB browser limit; the oldest entries go first. */
const MAX_SHUT = 80;

export function isPanelId(id: string): boolean {
  return id.length <= 48 && PANEL_ID.test(id);
}

export function parsePanels(cookie: string | undefined | null): string[] {
  if (!cookie) return [];
  const ids = cookie.split("~").filter(isPanelId);
  return [...new Set(ids)].slice(-MAX_SHUT);
}

export function serializePanels(shut: readonly string[]): string {
  return parsePanels(shut.join("~")).join("~");
}

/**
 * Opens or shuts one panel. `columns` are the panel ids of the columns the
 * panel shares a screen with: shutting the last open panel opens the first
 * panel of another column (or, with a single column, does nothing), so a
 * screen is never empty.
 */
export function togglePanel(shut: readonly string[], id: string, columns: readonly (readonly string[])[] = []): string[] {
  if (shut.includes(id)) return shut.filter((x) => x !== id);
  const next = [...shut, id];
  const all = columns.flat();
  if (!all.includes(id) || all.some((x) => !next.includes(x))) return next;
  const other = columns.find((c) => c.length > 0 && !c.includes(id));
  return other ? next.filter((x) => x !== other[0]) : [...shut];
}
