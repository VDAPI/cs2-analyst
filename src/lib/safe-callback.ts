/**
 * Where a visitor goes after signing in (`?callbackUrl=`), carried through
 * login, register, Steam, password recovery and the first steps. Pure:
 * covered by `npm run test:security`.
 */
export const AFTER_LOGIN = "/matches";

/** Not a destination: API routes, and the entry screens themselves (a loop). */
const REFUSED = /^\/(api|login|register|recover)(\/|$)/i;

/** The callback as a path on `origin`, or null when it is missing, elsewhere or refused. */
export function safeCallbackPath(raw: string | string[] | null | undefined, origin: string): string | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const url = new URL(raw, origin);
    // "/.//evil.com" stays on this origin but its path is "//evil.com", which
    // a browser would then read as another host.
    if (url.origin !== new URL(origin).origin || url.pathname.startsWith("//")) return null;
    if (REFUSED.test(url.pathname) || REFUSED.test(decodeURIComponent(url.pathname))) return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

/** A link to another entry screen that keeps the destination. */
export function withCallback(path: string, callback: string | null): string {
  return callback ? `${path}?callbackUrl=${encodeURIComponent(callback)}` : path;
}

/** The invite code when the destination is a team invite (/team/join/<code>, with or without `?gracz=`). */
export function inviteCodeIn(callback: string | null): string | null {
  return callback?.match(/^\/team\/join\/([A-Za-z0-9_-]{12})(?:\?|$)/)?.[1] ?? null;
}

/** The player of the roster a personal invite was sent to (`?gracz=<SteamID>`). */
export function invitedPlayerIn(callback: string | null): string | null {
  return callback?.match(/^\/team\/join\/[^?]+\?(?:.*&)?gracz=(7656119\d{10})(?:&|$)/)?.[1] ?? null;
}

/** Pulls the code out of a pasted invite link, or takes the code itself. */
export function inviteCodeFrom(text: string): string {
  const v = text.trim();
  const m = v.match(/\/team\/join\/([A-Za-z0-9_-]{12})/);
  return m ? m[1] : v;
}

/** Set on /welcome while a new backup code is on screen and not noted down yet. */
export const UNSAVED_CODE_COOKIE = "cs2a-code-unsaved";
