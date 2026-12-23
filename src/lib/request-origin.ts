/**
 * The origin (scheme://host:port) the browser used for this request, worked
 * out the same way NextAuth does it here (see followRequestAddress): with
 * AUTH_TRUST_HOST the forwarded / Host headers, otherwise NEXTAUTH_URL.
 *
 * The local Docker setup (S20) serves one app on several addresses at once
 * (http://localhost:3000, http://<Wi-Fi IP>:3000 on a phone,
 * https://localhost:3443), so a redirect built from NEXTAUTH_URL sends a
 * phone to "localhost", which is the phone itself.
 */
export function requestOrigin(headers: Headers, requestUrl?: string): string {
  const fallback = (process.env.NEXTAUTH_URL || process.env.APP_URL || requestUrl || "http://localhost:3000").replace(/\/+$/, "");
  if (!trustHost()) return safeOrigin(fallback) ?? "http://localhost:3000";
  const first = (v: string | null) => v?.split(",")[0]?.trim() || null;
  const host = first(headers.get("x-forwarded-host")) ?? first(headers.get("host"));
  if (!host) return safeOrigin(fallback) ?? "http://localhost:3000";
  let proto = first(headers.get("x-forwarded-proto"));
  if (!proto && requestUrl) proto = safeProtocol(requestUrl);
  return safeOrigin(`${proto === "http" ? "http" : "https"}://${host}`) ?? safeOrigin(fallback) ?? "http://localhost:3000";
}

/**
 * Since 4.24.15 next-auth uses NEXTAUTH_URL whenever it is set and ignores
 * AUTH_TRUST_HOST, which would send a phone on http://<Wi-Fi IP>:3000 to
 * "localhost" after signing in. With AUTH_TRUST_HOST the address moves to
 * APP_URL (links, metadata), so next-auth follows the request again.
 * Runs once at server start (src/instrumentation.ts).
 */
export function followRequestAddress(env: Record<string, string | undefined> = process.env): void {
  if (!trustHost(env) || !env.NEXTAUTH_URL) return;
  env.APP_URL ||= env.NEXTAUTH_URL;
  delete env.NEXTAUTH_URL;
}

function trustHost(env: Record<string, string | undefined> = process.env): boolean {
  const v = env.VERCEL ?? env.AUTH_TRUST_HOST;
  return !!v && v !== "false" && v !== "0";
}

function safeOrigin(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

function safeProtocol(url: string): string | null {
  try {
    return new URL(url).protocol.replace(":", "");
  } catch {
    return null;
  }
}
