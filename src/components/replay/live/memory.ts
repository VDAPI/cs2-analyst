/** What this tab was doing in the session, so a reload goes on with it. */
const storageKey = (matchId: string) => `cs2a-live:${matchId}`;

export type LiveMemory = { mode: "lead"; key: string } | { mode: "follow" };

export function remember(matchId: string, memory: LiveMemory) {
  try {
    sessionStorage.setItem(storageKey(matchId), JSON.stringify(memory));
  } catch {
    // Private mode: a reload asks to join again.
  }
}

export function forget(matchId: string) {
  try {
    sessionStorage.removeItem(storageKey(matchId));
  } catch {}
}

export function recall(matchId: string): LiveMemory | null {
  try {
    const raw = JSON.parse(sessionStorage.getItem(storageKey(matchId)) ?? "null") as Partial<{ mode: string; key: string }> | null;
    if (raw?.mode === "lead" && typeof raw.key === "string") return { mode: "lead", key: raw.key };
    return raw?.mode === "follow" ? { mode: "follow" } : null;
  } catch {
    return null;
  }
}
