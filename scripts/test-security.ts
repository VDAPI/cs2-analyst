/**
 * Regression test for S29: security and privacy. Run: npm run test:security
 *
 * 1. .dem validation: CS2 magic passes, CS:GO / junk / fixtures (outside E2E) don't.
 * 2. Rate limiter: fixed windows, per key, reset, Retry-After; client IP read
 *    from the right of X-Forwarded-For (a spoofed left entry changes nothing).
 * 3. Request body limits per API path.
 * 4. Security headers: CSP blocks framing/plugins, no eval in production, HSTS only on https.
 * 5. Account deletion confirmation words; legal texts PL/EN in step.
 * 5b. Account linking (FACEIT / Steam): redirects follow the address the
 *    browser used (phone on a Wi-Fi IP) and the FACEIT return cookie can't
 *    become an open redirect.
 * 5c. After-login destination: only a path on this site, carried between the
 *    entry screens (open redirects refused).
 * 5d. Backup code: entropy, format, hash-only comparison; one use even for two
 *    parallel resets; sessions from before a reset are refused; the export
 *    never holds the hash.
 * 6. Endpoint permissions (static): every API route authenticates or is a
 *    known public route, every admin route and admin page checks the role
 *    itself, and the expensive / abusable routes are rate-limited.
 *
 * No database, Redis or network needed.
 */
import { createRequire } from "node:module";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { classifyDemoHeader, CS2_DEMO_MAGIC, CSGO_DEMO_MAGIC, demoHeaderError } from "@/lib/security/demo-file";
import { clientIp, decide, hitRateLimit, MemoryStore, RATE_RULES, windowStart } from "@/lib/security/rate-limit";
import { bodyLimitFor, DEFAULT_BODY_LIMIT } from "@/lib/security/body-limit";
import { contentSecurityPolicy, securityHeaders } from "@/lib/security/headers";
import { isDeleteConfirmation } from "@/lib/account/delete";
import { legalDoc } from "@/lib/legal/content";
import { fixtureDemoText } from "@/lib/parsers/fixture-demo";
import { inviteCodeIn, invitedPlayerIn, safeCallbackPath, withCallback } from "@/lib/safe-callback";
import {
  findUserByEmail,
  hashRecoveryCode,
  changeRole, issueHelpCode,
  issueRecoveryCode,
  newRecoveryCode,
  recoveryCodeMatches,
  resetPassword,
  sessionStillValid,
} from "@/lib/account/recovery";
import type { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { followRequestAddress, requestOrigin } from "@/lib/request-origin";
import { accountRow } from "@/lib/steam/account-row";
import { faceitOAuthBaseUrl, faceitReturnOrigin } from "@/lib/faceit/oauth";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

interface FakeUser {
  id: string;
  name: string | null;
  email: string;
  password: string | null;
  recoveryCodeHash: string | null;
  recoveryCodeAt?: Date;
  sessionsValidFrom?: Date;
  role?: "USER" | "ADMIN";
  adminRemovedAt?: Date | null;
}

interface FakeHelpCode {
  id: string;
  userId: string;
  adminId: string;
  codeHash: string;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

/** Just the calls recovery.ts makes, over an array: reads are snapshots, updateMany is atomic (as in Postgres). */
function fakePrisma(users: FakeUser[], help: FakeHelpCode[] = []): PrismaClient {
  const tick = () => new Promise((r) => setTimeout(r, 1));
  type HelpWhere = { id?: string; userId?: string; usedAt?: null; expiresAt?: { gt: Date } };
  const helpHit = (w: HelpWhere) => (h: FakeHelpCode) =>
    (w.id === undefined || h.id === w.id) &&
    (w.userId === undefined || h.userId === w.userId) &&
    (w.usedAt === undefined || h.usedAt === null) &&
    (w.expiresAt === undefined || h.expiresAt > w.expiresAt.gt);
  const db = {
    $transaction: (run: (tx: unknown) => Promise<unknown>) => run(db),
    accountHelpCode: {
      async findFirst({ where }: { where: HelpWhere }) {
        await tick();
        const hit = help.filter(helpHit(where)).at(-1);
        return hit ? { ...hit } : null;
      },
      async updateMany({ where, data }: { where: HelpWhere; data: Partial<FakeHelpCode> }) {
        await tick();
        const hit = help.filter(helpHit(where));
        for (const h of hit) Object.assign(h, data);
        return { count: hit.length };
      },
      async create({ data }: { data: Omit<FakeHelpCode, "id" | "usedAt"> }) {
        await tick();
        help.push({ ...data, id: `h${help.length}`, usedAt: null });
      },
    },
    user: {
      async findUnique({ where }: { where: { id?: string; email?: string } }) {
        await tick();
        const u = users.find((x) => (where.id ? x.id === where.id : x.email === where.email));
        return u ? { ...u } : null;
      },
      async findMany({ where }: { where: { email: { equals: string } } }) {
        await tick();
        // An ILIKE, like Prisma's insensitive equals: "_" matches any character.
        const re = new RegExp(`^${where.email.equals.replace(/[.+]/g, "\\$&").replace(/_/g, ".")}$`, "i");
        return users.filter((x) => re.test(x.email)).map((x) => ({ ...x }));
      },
      async updateMany({ where, data }: { where: Partial<FakeUser>; data: Partial<FakeUser> }) {
        await tick();
        const hit = users.filter((u) => (Object.keys(where) as (keyof FakeUser)[]).every((k) => u[k] === where[k]));
        for (const u of hit) Object.assign(u, data);
        return { count: hit.length };
      },
    },
  };
  return db as unknown as PrismaClient;
}

const bytes = (s: string) => new Uint8Array(Buffer.from(s, "latin1"));

async function main() {
  // ─── 1. .dem validation ──────────────────────────────────
  check("CS2 demo passes", classifyDemoHeader(bytes(`${CS2_DEMO_MAGIC}\x01\x02rest`), false) === "cs2");
  check("CS:GO demo is recognised", classifyDemoHeader(bytes(`${CSGO_DEMO_MAGIC}xx`), false) === "csgo");
  check("CS:GO demo is refused with its own message", /CS:GO/.test(demoHeaderError("csgo") ?? ""));
  check("zip renamed to .dem is refused", demoHeaderError(classifyDemoHeader(bytes("PK\x03\x04abcdefgh"), false)) !== null);
  check("empty file is refused", classifyDemoHeader(new Uint8Array(), false) === "unknown");
  check("magic without NUL is refused", classifyDemoHeader(bytes("PBDEMS2x"), false) === "unknown");
  const fixture = bytes(fixtureDemoText(1));
  check("fixture demo refused outside E2E", classifyDemoHeader(fixture, false) === "unknown");
  check("fixture demo accepted in E2E", classifyDemoHeader(fixture, true) === "fixture");

  // ─── 2. Rate limiter ─────────────────────────────────────
  const rule = { max: 3, windowMs: 60_000 };
  check("window start aligns", windowStart(rule, 125_000) === 120_000);
  check("3rd hit allowed", decide(rule, 3, 180_000, 125_000).allowed);
  const fourth = decide(rule, 4, 180_000, 125_000);
  check("4th hit refused, retry after 55 s", !fourth.allowed && fourth.retryAfter === 55 && fourth.remaining === 0);

  const store = new MemoryStore();
  const t0 = 10 * RATE_RULES.register.windowMs; // start of a window
  const results = [];
  for (let i = 0; i < RATE_RULES.register.max + 1; i++) {
    results.push(await hitRateLimit("register", "1.2.3.4", { store, now: t0 + i }));
  }
  check("register: max allowed", results.slice(0, -1).every((r) => r.allowed));
  check("register: one more refused", !results[results.length - 1].allowed);
  check("other key unaffected", (await hitRateLimit("register", "5.6.7.8", { store, now: t0 })).allowed);
  check(
    "next window allowed again",
    (await hitRateLimit("register", "1.2.3.4", { store, now: t0 + RATE_RULES.register.windowMs })).allowed
  );
  check("rules are independent", (await hitRateLimit("upload", "1.2.3.4", { store, now: t0 })).allowed);

  check("one proxy: right-most hop is the client", clientIp({ "x-forwarded-for": "6.6.6.6, 1.2.3.4" }, 1) === "1.2.3.4");
  check("spoofed left entry ignored", clientIp(new Headers({ "x-forwarded-for": "9.9.9.9, 1.2.3.4" }), 1) === "1.2.3.4");
  check("two proxies: second from the right", clientIp({ "x-forwarded-for": "6.6.6.6, 1.2.3.4, 10.0.0.1" }, 2) === "1.2.3.4");
  check("short chain falls back to the left-most", clientIp({ "x-forwarded-for": "1.2.3.4" }, 3) === "1.2.3.4");
  check("x-real-ip fallback", clientIp({ "x-real-ip": "4.4.4.4" }, 1) === "4.4.4.4");
  check("no headers → unknown", clientIp({}, 1) === "unknown");
  check("AI daily cap matches the coach's", RATE_RULES.coachAiDaily.max === 40);

  // ─── 3. Body limits ──────────────────────────────────────
  check("JSON routes: 64 KB", bodyLimitFor("/api/auth/register") === DEFAULT_BODY_LIMIT);
  check("upload route: demo size", bodyLimitFor("/api/uploads") > 700 * 1024 * 1024);
  check("/api/uploads/<id> is JSON", bodyLimitFor("/api/uploads/abc") === DEFAULT_BODY_LIMIT);
  check("avatar: 5 MB", bodyLimitFor("/api/user/avatar") === 5 * 1024 * 1024);

  // ─── 4. Headers ──────────────────────────────────────────
  const prodCsp = contentSecurityPolicy({ dev: false });
  check("CSP forbids framing", prodCsp.includes("frame-ancestors 'none'"));
  check("CSP forbids plugins", prodCsp.includes("object-src 'none'"));
  check("CSP pins <base>", prodCsp.includes("base-uri 'self'"));
  check("no eval in production", !prodCsp.includes("unsafe-eval"));
  check("eval allowed in dev (Turbopack)", contentSecurityPolicy({ dev: true }).includes("unsafe-eval"));
  check(
    "Sentry ingest allowed only when set",
    contentSecurityPolicy({ dev: false, sentryDsn: "https://k@o1.ingest.sentry.io/2" }).includes("https://o1.ingest.sentry.io") &&
      !prodCsp.includes("sentry")
  );
  const names = (o: Parameters<typeof securityHeaders>[0]) => securityHeaders(o).map((h) => h.key);
  check("nosniff + DENY + referrer", ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"].every((k) => names({ dev: false }).includes(k)));
  check("HSTS on https", names({ dev: false, appUrl: "https://cs2.example" }).includes("Strict-Transport-Security"));
  check("no HSTS on https localhost / IP (S20 local setup)", !names({ dev: false, appUrl: "https://localhost:3443" }).includes("Strict-Transport-Security") && !names({ dev: false, appUrl: "https://192.168.1.5:3443" }).includes("Strict-Transport-Security"));
  check("no HSTS on http / dev", !names({ dev: false, appUrl: "http://localhost:3100" }).includes("Strict-Transport-Security") && !names({ dev: true, appUrl: "https://localhost:3000" }).includes("Strict-Transport-Security"));

  // ─── 5. Account deletion + legal texts ───────────────────
  check("USUŃ confirms", isDeleteConfirmation(" usuń "));
  check("DELETE confirms", isDeleteConfirmation("DELETE"));
  check("anything else doesn't", !isDeleteConfirmation("tak") && !isDeleteConfirmation(""));
  for (const kind of ["privacy", "terms"] as const) {
    const pl = legalDoc(kind, "pl");
    const en = legalDoc(kind, "en");
    check(`${kind}: PL and EN have the same sections`, pl.sections.length === en.sections.length && pl.sections.length > 5);
  }

  // ─── 5b. Account linking origins ─────────────────────────
  const envBefore = { trust: process.env.AUTH_TRUST_HOST, url: process.env.NEXTAUTH_URL };
  process.env.NEXTAUTH_URL = "http://localhost:3000";
  process.env.AUTH_TRUST_HOST = "true";
  const hdr = (h: Record<string, string>) => new Headers(h);
  check("origin: phone on the Wi-Fi IP", requestOrigin(hdr({ host: "192.168.1.23:3000", "x-forwarded-proto": "http" })) === "http://192.168.1.23:3000");
  check("origin: https proxy (S20 Caddy)", requestOrigin(hdr({ "x-forwarded-host": "localhost:3443", host: "app:3000", "x-forwarded-proto": "https" })) === "https://localhost:3443");
  check("origin: scheme from the URL without a forwarded proto", requestOrigin(hdr({ host: "localhost:3000" }), "http://localhost:3000/x") === "http://localhost:3000");
  check("origin: garbage host falls back", requestOrigin(hdr({ host: "a b/<" })) === "http://localhost:3000");
  delete process.env.AUTH_TRUST_HOST;
  check("origin: NEXTAUTH_URL without AUTH_TRUST_HOST", requestOrigin(hdr({ host: "evil.example" })) === "http://localhost:3000");
  // next-auth itself must follow the request too (4.24.15 prefers NEXTAUTH_URL when it is set).
  const { detectOrigin } = createRequire(import.meta.url)(resolve("node_modules/next-auth/utils/detect-origin.js")) as {
    detectOrigin(host: string, proto: string): string | undefined;
  };
  const appUrlBefore = process.env.APP_URL;
  delete process.env.APP_URL;
  followRequestAddress();
  check("next-auth: a fixed address stays without AUTH_TRUST_HOST", detectOrigin("evil.example", "http") === "http://localhost:3000");
  process.env.AUTH_TRUST_HOST = "true";
  followRequestAddress();
  check("next-auth: signs in on the phone's address", detectOrigin("192.168.1.23:3000", "http") === "http://192.168.1.23:3000");
  check("the configured address stays for links", process.env.APP_URL === "http://localhost:3000" && faceitOAuthBaseUrl() === "http://localhost:3000");
  if (appUrlBefore === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = appUrlBefore;
  process.env.AUTH_TRUST_HOST = envBefore.trust;
  process.env.NEXTAUTH_URL = envBefore.url;
  if (envBefore.trust === undefined) delete process.env.AUTH_TRUST_HOST;
  if (envBefore.url === undefined) delete process.env.NEXTAUTH_URL;
  // First Steam sign-in: only Account columns may reach the DB.
  const steamAccount = { userId: "u", type: "oauth" as const, provider: "steam", providerAccountId: "7656", id_token: "t", steamId: "7656" };
  const steamRow = accountRow(steamAccount);
  check("first Steam sign-in: steamId is not an Account column", !("steamId" in steamRow) && steamRow.providerAccountId === "7656" && steamRow.id_token === "t");
  check("FACEIT return: another port of the same host", faceitReturnOrigin("http://localhost:3000", "https://localhost:3443") === "http://localhost:3000");
  check("FACEIT return: another host is refused", faceitReturnOrigin("https://evil.example", "https://localhost:3443") === "https://localhost:3443");
  check("FACEIT return: javascript: refused", faceitReturnOrigin("javascript:alert(1)", "https://localhost:3443") === "https://localhost:3443");
  check("FACEIT return: no cookie", faceitReturnOrigin(undefined, "https://localhost:3443") === "https://localhost:3443");

  // ─── 5c. After-login destination ─────────────────────────
  const site = "https://cs2.example";
  const to = (raw: string | string[] | null | undefined) => safeCallbackPath(raw, site);
  check("callback: a path is kept with its query and hash", to("/team/join/Xk4pQ7mZr2Ta?a=1#b") === "/team/join/Xk4pQ7mZr2Ta?a=1#b");
  check("callback: absolute URL of this site becomes a path", to(`${site}/team`) === "/team");
  for (const bad of [
    "//evil.com",
    "///evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "/.//evil.com",
    `${site}//evil.com`,
    "/\t/evil.com",
    "https://evil.com/team",
    "https://cs2.example.evil.com/",
    "https://cs2.example@evil.com/",
    "http://cs2.example/team",
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "data:text/html,x",
    "/api/auth/signout",
    "/%61pi/auth/signout",
    "/team/../api/user/export",
    "/login?callbackUrl=/x",
    "/register",
    "/%",
    "",
  ]) {
    check(`callback refused: ${JSON.stringify(bad)}`, to(bad) === null);
  }
  check("callback refused: missing or repeated", to(null) === null && to(undefined) === null && to(["/a", "/b"]) === null);
  check("callback: /apidocs is not /api", to("/apidocs") === "/apidocs");
  const invite = "/team/join/Xk4pQ7mZr2Ta";
  check(
    "callback survives login → register → recover links",
    to(new URL(withCallback("/register", invite), site).searchParams.get("callbackUrl")) === invite && withCallback("/login", null) === "/login"
  );
  check("invite code read from the callback", inviteCodeIn(invite) === "Xk4pQ7mZr2Ta" && inviteCodeIn("/team/abc") === null && inviteCodeIn(null) === null);
  const personal = `${invite}?gracz=76561198000000011`;
  check("a personal invite keeps the code and the player", inviteCodeIn(personal) === "Xk4pQ7mZr2Ta" && invitedPlayerIn(personal) === "76561198000000011" && invitedPlayerIn(invite) === null && invitedPlayerIn(`${invite}?gracz=1`) === null);

  // ─── 5d. Backup code ─────────────────────────────────────
  const code = newRecoveryCode();
  check("code: 4 × 5 characters (100 bits), none of 0 O 1 I", /^([A-HJ-NP-Z2-9]{5}-){3}[A-HJ-NP-Z2-9]{5}$/.test(code));
  const seen = Array.from({ length: 2000 }, newRecoveryCode);
  check("code: no repeats, whole 32-character alphabet used", new Set(seen).size === 2000 && new Set(seen.join("").replace(/-/g, "")).size === 32);
  const stored = hashRecoveryCode(code);
  check("code: only a sha256 is stored", /^[0-9a-f]{64}$/.test(stored) && !stored.includes(code));
  check("code: case, spaces and dashes don't matter", recoveryCodeMatches(` ${code.toLowerCase().replace(/-/g, " ")} `, stored));
  check("code: another one doesn't match", !recoveryCodeMatches(newRecoveryCode(), stored));
  check("code: nothing matches a missing hash", !recoveryCodeMatches(code, null) && !recoveryCodeMatches("", null) && !recoveryCodeMatches("", ""));

  const oldPassword = await bcrypt.hash("stare-haslo-1", 4);
  const users: FakeUser[] = [
    { id: "u", name: null, email: "kuba_k@example.com", password: oldPassword, recoveryCodeHash: stored },
    { id: "x", name: null, email: "kubaXk@example.com", password: oldPassword, recoveryCodeHash: null },
    { id: "s", name: null, email: "7656@steamcommunity.com", password: null, recoveryCodeHash: null },
  ];
  const db = fakePrisma(users);
  check("lookup: '_' in an address is not a wildcard", (await findUserByEmail(db, "KUBA_K@example.com"))?.id === "u" && (await findUserByEmail(db, "kub__k@example.com")) === null);
  check("lookup: old mixed-case address still found", (await findUserByEmail(db, "kubaxk@example.com"))?.id === "x");
  const reset = (email: string, c: string, password = "nowe-haslo-1") => resetPassword(db, { email, code: c, password });
  check("reset: wrong code, unknown address, no code, Steam account → same null",
    (await reset("kuba_k@example.com", newRecoveryCode())) === null &&
      (await reset("nikt@example.com", code)) === null &&
      (await reset("kubaxk@example.com", code)) === null &&
      (await reset("7656@steamcommunity.com", code)) === null);
  check("reset: failures change nothing", users[0].password === oldPassword && users[0].recoveryCodeHash === stored && !users[0].sessionsValidFrom);
  const both = await Promise.all([reset("kuba_k@example.com", code, "pierwsze-1"), reset("kuba_k@example.com", code, "drugie-22")]);
  const winner = both.findIndex(Boolean);
  check("reset: two parallel requests, one uses the code", both.filter(Boolean).length === 1);
  check("reset: the winner's password and next code are stored",
    (await bcrypt.compare(["pierwsze-1", "drugie-22"][winner], users[0].password ?? "")) && recoveryCodeMatches(both[winner] ?? "", users[0].recoveryCodeHash));
  check("reset: a used code is dead", (await reset("kuba_k@example.com", code)) === null);
  const cutoff = users[0].sessionsValidFrom ?? null;
  check("session: from before the reset refused, after it accepted",
    cutoff !== null && !sessionStillValid(cutoff.getTime() - 1, cutoff) && sessionStillValid(cutoff.getTime(), cutoff));
  check("session: a token without the sign-in time passes only without a cut-off",
    sessionStillValid(undefined, null) && !sessionStillValid(undefined, cutoff) && !sessionStillValid("9999999999999", cutoff));

  const issue = (id: string, password: string) => issueRecoveryCode(db, id, password);
  check("new code: needs the password", JSON.stringify(await issue("x", "zle")) === '{"error":"wrong_password"}' && users[1].recoveryCodeHash === null);
  check("new code: not for a Steam account", JSON.stringify(await issue("s", "x")) === '{"error":"no_password"}');
  const issued = await Promise.all([issue("x", "stare-haslo-1"), issue("x", "stare-haslo-1")]);
  const good = issued.flatMap((r) => ("code" in r ? [r.code] : []));
  check("new code: of two parallel ones only the stored one is shown", good.length === 1 && recoveryCodeMatches(good[0], users[1].recoveryCodeHash));

  // ─── 5e. Help code from an admin ─────────────────────────
  const ownCode = newRecoveryCode();
  const people: FakeUser[] = [
    { id: "p", name: null, email: "gracz@example.com", password: oldPassword, recoveryCodeHash: hashRecoveryCode(ownCode), role: "USER" },
    { id: "a", name: null, email: "admin@example.com", password: oldPassword, recoveryCodeHash: null, role: "ADMIN" },
    { id: "s", name: null, email: "7656@steamcommunity.com", password: null, recoveryCodeHash: null, role: "USER" },
  ];
  const log: FakeHelpCode[] = [];
  const hdb = fakePrisma(people, log);
  const give = async (id = "p") => {
    const r = await issueHelpCode(hdb, id, "a");
    return "code" in r ? r.code : r.error;
  };
  const spend = (c: string, email = "gracz@example.com") => resetPassword(hdb, { email, code: c, password: "nowe-haslo-1" });
  check("help code: refused for an admin, a Steam account and a missing one",
    (await give("a")) === "is_admin" && (await give("s")) === "no_password" && (await give("nikt")) === "not_found" && log.length === 0);
  const h1 = await give();
  check("help code: who, for whom, only a hash, one day",
    log[0].adminId === "a" && log[0].userId === "p" && log[0].codeHash === hashRecoveryCode(h1) && log[0].expiresAt.getTime() - log[0].createdAt.getTime() === 86_400_000);
  check("help code: the player's own code is untouched", recoveryCodeMatches(ownCode, people[0].recoveryCodeHash));
  const h2 = await give();
  check("help code: a newer one replaces it", (await spend(h1)) === null && log.length === 2);
  check("help code: only for its own account", (await spend(h2, "admin@example.com")) === null);
  const race = await Promise.all([spend(h2), spend(h2)]);
  const next = race.find(Boolean) ?? "";
  check("help code: two parallel requests, one uses it", race.filter(Boolean).length === 1 && log[1].usedAt !== null);
  check("help code: works once, gives the player a new own code, ends old sessions",
    (await spend(h2)) === null && recoveryCodeMatches(next, people[0].recoveryCodeHash) && (await spend(ownCode)) === null && people[0].sessionsValidFrom !== undefined);
  const h3 = await give();
  log[2].expiresAt = new Date(Date.now() - 1);
  check("help code: dead after its day", (await spend(h3)) === null);
  const h4 = await give();
  await issueRecoveryCode(hdb, "p", "nowe-haslo-1");
  check("help code: a new code made in Settings cancels it", (await spend(h4)) === null && log[3].usedAt === null);
  const h5 = await give();
  const mine = await issueRecoveryCode(hdb, "p", "zle-haslo");
  check("help code: …but not with a wrong password", "error" in mine && (await spend(h5)) !== null);
  const h6 = await give();
  const own2 = await spend(h6);
  const h7 = await give();
  const own3 = (await spend(own2 ?? "")) ?? "";
  check("help code: resetting with the own code cancels it", own2 !== null && own3 !== "" && (await spend(h7)) === null);

  const h8 = await give();
  await changeRole(hdb, "p", "ADMIN");
  check("help code: dead once the player becomes an admin", (await spend(h8)) === null && (await give()) === "is_admin");
  people[0].role = "USER";
  const h9 = await give();
  people[0].role = "ADMIN"; // e.g. `npm run admin:grant`, which leaves codes alone
  check("help code: never opens an admin account, the own code does", (await spend(h9)) === null && (await spend(own3)) !== null);
  await changeRole(hdb, "a", "USER");
  check("help code: not for a day after the admin role was taken", (await give("a")) === "was_admin");
  await changeRole(hdb, "a", "USER");
  people[1].adminRemovedAt = new Date(Date.now() - 86_400_001);
  check("help code: possible after that day", (await give("a")).length > 20);

  const lib = (f: string) => readFileSync(join(process.cwd(), "src/lib", f), "utf8");
  const helpRoute = readFileSync(join(process.cwd(), "src/app/api/admin/users/[id]/help-code/route.ts"), "utf8");
  check("help code route: limited, never cached, never logs the code",
    /rateLimit\("helpCode"/.test(helpRoute) && /no-store/.test(helpRoute) && !/console\.\w+\([^\n]*(result|helpCode|\.code)/.test(helpRoute));
  check("export: never the code's hash", !/recoveryCodeHash/.test(lib("account/export.ts")));
  check("sessions: the cut-off is checked in the session callback", /sessionStillValid\(token\.signedInAt, dbUser\.sessionsValidFrom\)/.test(lib("auth.ts")));
  check("sessions: a Steam sign-in never attaches to a cookie from before a reset", /jwt: \{ decode: decodeLiveSession \}/.test(readFileSync(join(process.cwd(), "src/app/api/auth/[...nextauth]/route.ts"), "utf8")));
  check(
    "sessions: app screens send a session without a user to sign in",
    ["src/app/(dashboard)/layout.tsx", "src/app/upload/layout.tsx"].every((f) => /if \(!session\?\.user\?\.id\) redirect\("\/login"\)/.test(readFileSync(join(process.cwd(), f), "utf8")))
  );

  // ─── 6. Endpoint permissions (static review) ─────────────
  const root = join(process.cwd(), "src/app");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : [p];
    });
  const routes = files(join(root, "api")).filter((f) => f.endsWith("route.ts"));
  // Public on purpose, each with its own guard.
  const PUBLIC: Record<string, RegExp> = {
    "api/auth/register/route.ts": /rateLimit\("register"/, // per-IP limit
    "api/auth/recover/route.ts": /rateLimit\("recoverIp"[\s\S]*rateLimit\("recoverEmail"/, // per-IP and per-address limits, one-time code
    "api/faceit/webhooks/demo-ready/route.ts": /timingSafeEqual/, // shared secret
    "api/auth/[...nextauth]/route.ts": /NextAuth/,
    "api/billing/webhook/route.ts": /verifyStripeSignature\(/, // Stripe-Signature HMAC
    "api/discord/interactions/route.ts": /verifyDiscordSignature\(/, // Ed25519 signature
  };
  const AUTH = /getServerSession|sessionUserId|getAdminUser|getMatchAccess|ownMatchWhere/;
  const unguarded: string[] = [];
  for (const f of routes) {
    const rel = relative(root, f).replace(/\\/g, "/");
    const src = readFileSync(f, "utf8");
    const pub = PUBLIC[rel];
    if (pub ? !pub.test(src) : !AUTH.test(src)) unguarded.push(rel);
    if (rel.startsWith("api/admin/") && !src.includes("getAdminUser")) unguarded.push(`${rel} (no admin check)`);
  }
  check(`every API route is guarded${unguarded.length ? `: ${unguarded.join(", ")}` : ""}`, unguarded.length === 0);
  check("debug route is development-only", /NODE_ENV !== "development"/.test(readFileSync(join(root, "api/debug/user/route.ts"), "utf8")));

  const adminPages = files(join(root, "(dashboard)/admin")).filter((f) => f.endsWith("page.tsx"));
  const openAdmin = adminPages.filter((f) => !readFileSync(f, "utf8").includes("requireAdminPage()"));
  check(
    `every admin page checks the role itself${openAdmin.length ? `: ${openAdmin.map((f) => relative(root, f)).join(", ")}` : ""}`,
    adminPages.length >= 4 && openAdmin.length === 0
  );

  const LIMITED: Record<string, string> = {
    "api/uploads/route.ts": "upload",
    "api/scouting/route.ts": "scouting",
    "api/scouting/ground/route.ts": "scoutingGround",
    "api/coach/match/route.ts": "coach",
    "api/coach/plan/route.ts": "coach",
    "api/faceit/sync/route.ts": "sync",
    "api/steam/sync/route.ts": "sync",
    "api/faceit/analyze/route.ts": "analyze",
    "api/uploads/[id]/retry/route.ts": "analyze",
    "api/user/avatar/route.ts": "avatar",
    "api/user/account/route.ts": "account",
    "api/user/export/route.ts": "account",
    "api/user/recovery-code/route.ts": "recoveryCode",
    "api/shares/route.ts": "write",
    "api/teams/route.ts": "write",
    "api/teams/join/route.ts": "teamJoin",
    "api/teams/[teamId]/route.ts": "write",
    "api/teams/[teamId]/members/[memberId]/route.ts": "write",
    "api/teams/[teamId]/rivals/route.ts": "write",
    "api/teams/[teamId]/rivals/[rivalId]/route.ts": "write",
    "api/teams/[teamId]/rivals/[rivalId]/demos/route.ts": "write",
    "api/teams/[teamId]/folders/route.ts": "write",
    "api/teams/[teamId]/folders/[folderId]/route.ts": "write",
    "api/teams/[teamId]/folders/import/route.ts": "write",
    "api/teams/[teamId]/boards/route.ts": "write",
    "api/teams/[teamId]/boards/[boardId]/route.ts": "write",
    "api/friends/route.ts": "friendAdd",
    "api/friends/add/route.ts": "friendAdd",
    "api/friends/code/route.ts": "write",
    "api/friends/[id]/route.ts": "write",
    "api/billing/checkout/route.ts": "billing",
    "api/billing/portal/route.ts": "billing",
    "api/billing/sync/route.ts": "billing",
    "api/discord/link/route.ts": "write",
    "api/discord/settings/route.ts": "write",
    "api/discord/test/route.ts": "discordTest",
    "api/teams/[teamId]/discord-test/route.ts": "discordTest",
    "api/matches/[matchId]/role/route.ts": "write",
    "api/matches/[matchId]/live/route.ts": "write",
    "api/matches/[matchId]/live/state/route.ts": "replayLive",
    "api/matches/[matchId]/live/presence/route.ts": "replayLive",
    "api/matches/[matchId]/notes/route.ts": "write",
    "api/matches/[matchId]/notes/seen/route.ts": "write",
    "api/matches/[matchId]/notes/[noteId]/route.ts": "write",
  };
  const missing = Object.entries(LIMITED)
    .filter(([rel, rule]) => !readFileSync(join(root, rel), "utf8").includes(`rateLimit("${rule}"`))
    .map(([rel]) => rel);
  check(`abusable routes are rate-limited${missing.length ? `: ${missing.join(", ")}` : ""}`, missing.length === 0);
  check("sign-in is rate-limited", /hitRateLimit\("loginEmail"/.test(readFileSync(join(process.cwd(), "src/lib/auth.ts"), "utf8")));

  // ─── Report ──────────────────────────────────────────────
  let failed = 0;
  for (const [label, ok] of checks) {
    if (!ok) failed++;
    console.log(`${ok ? "✓" : "✗"} ${label}`);
  }
  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  if (failed) process.exit(1);
}

void main();
