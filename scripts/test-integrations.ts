/**
 * Regression test for S26: Discord bot and the browser extension.
 * Run: npm run test:integrations
 *
 * 1. Link codes (format, typing tolerance, hash) and channel webhook URLs (Discord hosts only).
 * 2. Interaction signatures (Ed25519, stale timestamps, tampering).
 * 3. Slash commands: definitions Discord accepts, the handler on fake data
 *    (not linked, link, stats, last match, PL/EN, errors).
 * 4. Message bodies: stats summary, notification links to the report, no pings.
 * 5. REST client on a fake fetch: DM, webhook, 429 retry, command registration.
 * 6. FACEIT: the stored row of a match from the extension; the room page route exists and needs login.
 * 7. Extension: manifest, files, PL/EN messages, room link parsing and the app link.
 *
 * No database, Redis, Discord or network needed.
 */
import { generateKeyPairSync, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import {
  formatLinkCode,
  hashLinkCode,
  LINK_CODE_LENGTH,
  maskWebhookUrl,
  newLinkCode,
  normalizeLinkCode,
  normalizeWebhookUrl,
} from "@/lib/discord/link";
import { verifyDiscordSignature } from "@/lib/discord/signature";
import { COMMAND, COMMANDS } from "@/lib/discord/commands";
import {
  handleInteraction,
  interactionLocale,
  INTERACTION_COMMAND,
  INTERACTION_PING,
  RESPONSE_MESSAGE,
  RESPONSE_PONG,
  type DiscordDeps,
  type Interaction,
  type InteractionResponse,
} from "@/lib/discord/handler";
import {
  EPHEMERAL,
  issueTitle,
  notificationMessage,
  summarizeStats,
  type DiscordMessage,
  teamMatchMessage,
  type LastMatchSummary,
  type StatsMatch,
} from "@/lib/discord/format";
import { teamMatchSummary } from "@/lib/discord/team";
import { buildTeamDashboard, type TeamMatchInput } from "@/lib/team/stats";
import { executeWebhook, registerCommands, sendDirectMessage, appBaseUrl } from "@/lib/discord/rest";
import { backoffMs, FATAL_CLOSE_CODES } from "@/lib/discord/gateway";
import { getMatchHistory } from "@/lib/faceit/api";
import { factionScore, faceitMatchRow } from "@/lib/faceit/sync";
import { faceitOwnScore } from "@/lib/match-score";
import type { FaceitMatchDetail } from "@/lib/faceit/types";
import { RATE_RULES } from "@/lib/security/rate-limit";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

const APP = "https://app.example";

function fakeDeps(over: Partial<DiscordDeps> = {}): DiscordDeps & { calls: string[] } {
  const calls: string[] = [];
  const linked = new Map<string, { userId: string; locale: string }>([["111", { userId: "u1", locale: "pl" }]]);
  const goodHash = hashLinkCode("ABCDEFGH");
  return {
    calls,
    appUrl: APP,
    async findLinked(id) {
      return linked.get(id) ?? null;
    },
    async linkByCode(hash, id) {
      calls.push(`link:${id}`);
      if (hash !== goodHash) return null;
      linked.set(id, { userId: "u2", locale: "en" });
      return { name: "Gracz" };
    },
    async unlink(id) {
      return linked.delete(id);
    },
    async loadStats(userId, n) {
      calls.push(`stats:${userId}:${n}`);
      return summarizeStats("Gracz", MATCHES.slice(0, n));
    },
    async loadLastMatch(userId) {
      calls.push(`last:${userId}`);
      return LAST;
    },
    ...over,
  };
}

const MATCHES: StatsMatch[] = [
  { map: "de_mirage", date: "2026-10-10T18:00:00Z", result: "W", kills: 24, deaths: 15, assists: 4, adr: 92, hsPercent: 50, hltvRating: 1.3 },
  { map: "de_mirage", date: "2026-10-09T18:00:00Z", result: "W", kills: 20, deaths: 18, assists: 6, adr: 80, hsPercent: 45, hltvRating: 1.1 },
  { map: "de_inferno", date: "2026-10-08T18:00:00Z", result: "L", kills: 12, deaths: 20, assists: 2, adr: 60, hsPercent: 30, hltvRating: 0.7 },
  { map: "de_inferno", date: "2026-10-07T18:00:00Z", result: "D", kills: 16, deaths: 16, assists: 3, adr: 75, hsPercent: 40, hltvRating: 1.0 },
];

const LAST: LastMatchSummary = {
  matchId: "m42",
  map: "de_mirage",
  date: "2026-10-10T18:00:00Z",
  name: "Gracz",
  ownScore: 13,
  enemyScore: 9,
  result: "W",
  kills: 24,
  deaths: 15,
  assists: 4,
  adr: 92.4,
  hsPercent: 50,
  hltvRating: 1.31,
  topIssues: ["moving_shot", "untraded_death"],
};

function command(name: string, opts: Interaction["data"] extends infer D ? Partial<NonNullable<D>> : never = {}, extra: Partial<Interaction> = {}): Interaction {
  return {
    id: "i1",
    type: INTERACTION_COMMAND,
    token: "tok",
    locale: "pl",
    data: { name, ...opts },
    member: { user: { id: "111", username: "gracz" } },
    ...extra,
  };
}

const msg = (r: InteractionResponse): DiscordMessage => (r.type === RESPONSE_MESSAGE ? r.data : {});
const text = (r: InteractionResponse) => JSON.stringify(msg(r));

async function main() {
  // ─── 1. Link codes and webhooks ──────────────────────────
  const code = newLinkCode();
  check("link code has 8 unambiguous characters", code.length === LINK_CODE_LENGTH && !/[01OIL]/.test(code));
  check("typed code: lowercase and dash accepted", normalizeLinkCode(formatLinkCode(code).toLowerCase()) === code);
  check("code with O/0 refused", normalizeLinkCode("ABCD0FGH") === null && normalizeLinkCode("ABCDOFGH") === null);
  check("wrong length refused", normalizeLinkCode("ABC") === null && normalizeLinkCode(null) === null);
  check("hash is stable and not the code", hashLinkCode(code) === hashLinkCode(code) && !hashLinkCode(code).includes(code));
  check("two codes differ", newLinkCode() !== newLinkCode() || newLinkCode() !== newLinkCode());

  const hook = "https://discord.com/api/webhooks/123456789012345678/abcdefghijklmnopqrstuvwxyz_-ABCDEFG";
  check("webhook accepted", normalizeWebhookUrl(hook) === hook);
  check("discordapp.com + api version normalised", normalizeWebhookUrl(hook.replace("discord.com/api/", "discordapp.com/api/v10/")) === hook);
  check("ptb host accepted", normalizeWebhookUrl(hook.replace("discord.com", "ptb.discord.com")) === hook);
  for (const bad of [
    hook.replace("https:", "http:"),
    hook.replace("discord.com", "discord.com.evil.example"),
    hook.replace("discord.com", "evil.example"),
    hook.replace("https://", "https://user:pw@"),
    hook.replace("discord.com", "discord.com:8443"),
    "https://discord.com/api/channels/123/messages",
    "not a url",
    "",
  ]) {
    check(`webhook refused: ${bad.slice(0, 50) || "(empty)"}`, normalizeWebhookUrl(bad) === null);
  }
  check("masked webhook hides the token", !maskWebhookUrl(hook).includes("abcdefghij") && maskWebhookUrl(hook).includes("123456789012345678"));

  // ─── 2. Signatures ───────────────────────────────────────
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const pubHex = (publicKey.export({ format: "der", type: "spki" }) as Buffer).subarray(12).toString("hex");
  const now = 1_760_000_000;
  const body = JSON.stringify({ type: 1 });
  const sig = (ts: string, b: string) => sign(null, Buffer.from(ts + b), privateKey).toString("hex");
  const good = { publicKeyHex: pubHex, signature: sig(String(now), body), timestamp: String(now), body, nowSeconds: now };
  check("valid signature passes", verifyDiscordSignature(good));
  check("tampered body fails", !verifyDiscordSignature({ ...good, body: JSON.stringify({ type: 2 }) }));
  check("other timestamp fails", !verifyDiscordSignature({ ...good, timestamp: String(now + 1) }));
  check("stale request fails", !verifyDiscordSignature({ ...good, nowSeconds: now + 3600 }));
  check("missing headers fail", !verifyDiscordSignature({ ...good, signature: null }) && !verifyDiscordSignature({ ...good, timestamp: null }));
  check("no key configured fails", !verifyDiscordSignature({ ...good, publicKeyHex: undefined }));
  check("malformed key fails", !verifyDiscordSignature({ ...good, publicKeyHex: "zz" }));
  const other = generateKeyPairSync("ed25519").publicKey.export({ format: "der", type: "spki" }) as Buffer;
  check("another app's key fails", !verifyDiscordSignature({ ...good, publicKeyHex: other.subarray(12).toString("hex") }));

  // ─── 3. Commands and the handler ─────────────────────────
  const NAME = /^[-_\p{Ll}\p{N}]{1,32}$/u;
  const names = COMMANDS.flatMap((c) => [c.name, ...Object.values(c.name_localizations ?? {}), ...(c.options ?? []).flatMap((o) => [o.name, ...Object.values(o.name_localizations ?? {})])]);
  check("command and option names are valid for Discord", names.every((n) => NAME.test(n)));
  const descs = COMMANDS.flatMap((c) => [c.description, ...Object.values(c.description_localizations ?? {}), ...(c.options ?? []).flatMap((o) => [o.description, ...Object.values(o.description_localizations ?? {})])]);
  check("descriptions 1–100 characters", descs.every((d) => d.length >= 1 && d.length <= 100));
  check("every command has an English name or description", COMMANDS.every((c) => c.description_localizations?.["en-US"]));
  check("spec commands exist: /stats, /ostatni-mecz", COMMANDS.some((c) => c.name === "stats") && COMMANDS.some((c) => c.name === "ostatni-mecz"));

  const ping = await handleInteraction({ id: "p", type: INTERACTION_PING, token: "t" }, fakeDeps());
  check("PING → PONG", ping.type === RESPONSE_PONG);

  const deps = fakeDeps();
  const notLinked = await handleInteraction(command(COMMAND.stats, {}, { member: { user: { id: "999", username: "x" } } }), deps);
  check("/stats when not linked explains how to link", text(notLinked).includes("/polacz") && text(notLinked).includes(`${APP}/settings#discord`));
  check("replies are ephemeral", msg(notLinked).flags === EPHEMERAL);
  const notLinkedEn = await handleInteraction(command(COMMAND.stats, {}, { locale: "en-US", member: { user: { id: "999", username: "x" } } }), deps);
  check("…in English for an English client", text(notLinkedEn).includes("isn't linked"));

  const bad = await handleInteraction(command(COMMAND.link, { options: [{ name: "kod", type: 3, value: "ZZZZ-ZZZZ" }] }, { member: { user: { id: "222", username: "n" } } }), deps);
  check("wrong code → invalid", text(bad).includes("wygasł"));
  const malformed = await handleInteraction(command(COMMAND.link, { options: [{ name: "kod", type: 3, value: "x" }] }, { member: { user: { id: "222", username: "n" } } }), deps);
  check("malformed code never reaches the database", text(malformed).includes("wygasł") && deps.calls.filter((c) => c === "link:222").length === 1);
  const ok = await handleInteraction(command(COMMAND.link, { options: [{ name: "kod", type: 3, value: "abcd-efgh" }] }, { user: { id: "222", username: "n" }, member: undefined }), deps);
  check("right code links (DM context, account language)", text(ok).includes("Linked to the CS2 Analyst account Gracz"));
  const nowLinked = await deps.findLinked("222");
  check("…and the account is linked", nowLinked?.userId === "u2");

  const stats = await handleInteraction(command(COMMAND.stats, { options: [{ name: "mecze", type: 4, value: 3 }] }), deps);
  const embed = msg(stats).embeds?.[0];
  check("/stats asks for the requested number of matches", deps.calls.includes("stats:u1:3"));
  check("/stats embed: title, record, link to progress", !!embed?.title?.includes("Gracz") && embed.url === `${APP}/training?tab=postep` && JSON.stringify(embed.fields).includes("2-1-0"));
  await handleInteraction(command(COMMAND.stats, { options: [{ name: "mecze", type: 4, value: 500 }] }), deps);
  check("/stats caps the match count", deps.calls.includes("stats:u1:50"));

  const last = await handleInteraction(command(COMMAND.lastMatch), deps);
  const lastEmbed = msg(last).embeds?.[0];
  check("/ostatni-mecz links the report", lastEmbed?.url === `${APP}/report/m42` && JSON.stringify(lastEmbed).includes(`(${APP}/report/m42)`));
  check("/ostatni-mecz: map, score, result, top issues", !!lastEmbed?.title?.includes("Mirage") && lastEmbed.title.includes("13:9") && lastEmbed.title.includes("Wygrana") && JSON.stringify(lastEmbed.fields).includes("1. Strzelasz w ruchu"));
  check("English issue titles come from the English catalog", issueTitle("moving_shot", "en") === "You shoot while moving");

  const empty = await handleInteraction(command(COMMAND.lastMatch), fakeDeps({ loadLastMatch: async () => null }));
  check("no matches → upload link", text(empty).includes(`${APP}/upload`));
  const broken = await handleInteraction(command(COMMAND.stats), fakeDeps({ loadStats: async () => { throw new Error("db down"); } }));
  check("a failing query answers with an error, not a timeout", text(broken).includes("Coś poszło nie tak"));
  const unknown = await handleInteraction(command("cokolwiek"), deps);
  check("unknown command answered", text(unknown).includes("Nie znam"));
  const unlinked = await handleInteraction(command(COMMAND.unlink), deps);
  check("/rozlacz unlinks", text(unlinked).includes("Odłączono") && (await deps.findLinked("111")) === null);
  check("locale: account first, then client", interactionLocale({ locale: "en-US" }, { userId: "u", locale: "pl" }) === "pl" && interactionLocale({ locale: "pl" }) === "pl" && interactionLocale({ locale: "de" }) === "en");
  check("/polacz attempts are rate-limited per Discord account", RATE_RULES.discordLink.max <= 20);

  // ─── 4. Message bodies ───────────────────────────────────
  const s = summarizeStats("Gracz", MATCHES)!;
  check("summary: record and K/D", s.wins === 2 && s.losses === 1 && s.draws === 1 && Math.abs(s.kd - 72 / 69) < 1e-9);
  check("summary: best map needs 2 matches and wins", s.bestMap?.map === "de_mirage" && s.bestMap.wins === 2);
  check("summary: one match → no best map", summarizeStats("x", MATCHES.slice(0, 1))?.bestMap === null);
  check("summary: none → null", summarizeStats("x", []) === null);

  const done = notificationMessage("pl", { type: "ANALYSIS_DONE", matchId: "m1", data: { map: "de_mirage", score: "13:9" } }, `${APP}/`);
  check("notification links the report", done.embeds?.[0].url === `${APP}/report/m1` && !!done.embeds?.[0].description?.includes("Mirage 13:9"));
  check("notification never pings", JSON.stringify(done.allowed_mentions) === JSON.stringify({ parse: [] }));
  const failed = notificationMessage("en", { type: "ANALYSIS_FAILED", matchId: null, data: { fileName: "x.dem", failure: "server" } }, APP);
  check("failed notification links the match list, in English", failed.embeds?.[0].url === `${APP}/matches` && failed.embeds?.[0].title === "Analysis failed");
  check("app URL falls back to NEXTAUTH_URL", appBaseUrl({ NEXTAUTH_URL: "https://x.example/" } as NodeJS.ProcessEnv) === "https://x.example");

  // ─── 5. REST client ──────────────────────────────────────
  const requests: Array<{ url: string; method: string; auth: string | null; body: unknown }> = [];
  let rateLimitOnce = true;
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    requests.push({ url, method: init?.method ?? "GET", auth: headers.Authorization ?? null, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith("/users/@me/channels")) return new Response(JSON.stringify({ id: "dm1" }), { status: 200 });
    if (url.includes("/webhooks/") && rateLimitOnce) {
      rateLimitOnce = false;
      return new Response(JSON.stringify({ retry_after: 0.01 }), { status: 429 });
    }
    return new Response(null, { status: 204 });
  }) as typeof fetch;
  await sendDirectMessage("bot-token", "111", done, fakeFetch);
  check("DM: opens the channel, then posts, with the bot token", requests[0].url.endsWith("/users/@me/channels") && requests[1].url.endsWith("/channels/dm1/messages") && requests[1].auth === "Bot bot-token");
  requests.length = 0;
  await executeWebhook(hook, { ...done, flags: EPHEMERAL }, fakeFetch);
  const posted = requests[requests.length - 1];
  check("webhook: retried after 429, no bot token, no flags", requests.length === 2 && posted.auth === null && !(posted.body as Record<string, unknown>).flags);
  requests.length = 0;
  await registerCommands("bot-token", "app1", COMMANDS, fakeFetch);
  check("commands registered with one bulk PUT", requests.length === 1 && requests[0].method === "PUT" && requests[0].url.endsWith("/applications/app1/commands"));
  check("gateway: backoff grows and caps, bad token is fatal", backoffMs(0) === 1000 && backoffMs(3) === 8000 && backoffMs(20) === 60_000 && FATAL_CLOSE_CODES.has(4004));

  // ─── Team channel ────────────────────────────────────────
  const teamInput = (id: string, own: number, opp: number, tradedDeaths: number): TeamMatchInput => ({
    matchId: id,
    map: "de_mirage",
    date: "2026-12-20T18:00:00.000Z",
    teamSide: "T",
    scoreCT: opp,
    scoreT: own,
    rounds: [],
    players: [{ steamId: "1", name: "a", team: "T", kills: 1, deaths: 10, assists: 0, adr: 1, hltvRating: 1, firstKills: 0, firstDeaths: 0, clutchWins: 0, clutchAttempts: 0, utilityDamage: 0, flashAssists: 0 }],
    trades: [{ steamId: "1", deaths: 10, tradedDeaths, tradeChances: 0, tradesMade: 0 }],
    findings: [
      ...Array.from({ length: 3 }, () => ({ steamId: "1", type: "untraded_death", category: "teamplay", severity: "high" })),
      ...Array.from({ length: 9 }, () => ({ steamId: "1", type: "moving_shot", category: "shooting", severity: "high" })),
      { steamId: "1", type: "bad_force", category: "economy", severity: "low" },
    ],
  });
  const dash = (...m: TeamMatchInput[]) => buildTeamDashboard(m, ["1"]);
  const lost = teamMatchSummary(dash(teamInput("m1", 9, 13, 4)), dash(...["a", "b", "c"].map((id) => teamInput(id, 13, 5, 6))), "T");
  check("team channel: the team's score first, loss", lost.own === 9 && lost.opp === 13 && lost.result === "L");
  check("team channel: trade share and the usual one", lost.trade === 40 && lost.usualTrade === 60);
  check("team channel: only team mistakes seen at least twice", JSON.stringify(lost.mistakes) === '[{"type":"untraded_death","count":3}]');
  check("team channel: no usual from fewer than 3 matches", teamMatchSummary(dash(teamInput("m1", 9, 13, 4)), dash(teamInput("a", 13, 5, 6)), "T").usualTrade === null);
  const teamEmbed = teamMatchMessage("pl", lost, APP).embeds![0];
  check("team channel: title, colour, links teammates can open",
    teamEmbed.title === "Mirage · 9:13 · Przegrana" && teamEmbed.color === 0xff4d6a &&
    teamEmbed.fields!.at(-1)!.value.includes(`${APP}/matches/m1/team?side=T`) && teamEmbed.fields!.at(-1)!.value.includes(`${APP}/replay/m1`) && !JSON.stringify(teamEmbed).includes("/report/"));
  check("team channel: the match date in the footer", /\d{4}/.test(teamEmbed.footer?.text ?? ""));
  check("team channel: a test says so", teamMatchMessage("pl", lost, APP, { test: true }).embeds![0].title!.startsWith("Test · "));

  // ─── 6. FACEIT ───────────────────────────────────────────
  const details = {
    match_id: "1-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    status: "FINISHED",
    finished_at: 1_760_000_000,
    competition_name: "5v5 RANKED",
    faceit_url: "https://www.faceit.com/{lang}/cs2/room/1-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    demo_url: ["https://demos.example/x.dem.zst"],
    results: { winner: "faction2", score: { faction1: 9, faction2: 13 } },
    teams: {
      faction1: { roster: [{ player_id: "other" }] },
      faction2: { roster: [{ player_id: "me" }] },
    },
    voting: { map: { pick: ["de_mirage"] } },
  } as unknown as FaceitMatchDetail;
  const row = faceitMatchRow(details, "me");
  check("extension match row: map, score, result, url", row.map === "de_mirage" && row.score === "9-13" && row.result === "WIN" && row.faceitUrl.includes("/en/cs2/room/"));
  check("FACEIT score: rounds, not maps won", factionScore({
    ...details,
    results: { winner: "faction2", score: { faction1: 0, faction2: 1 } },
    detailed_results: [{ factions: { faction1: { score: 9 }, faction2: { score: 13 } } }],
  }) === "9-13");
  check("FACEIT score from the player's side",
    faceitOwnScore("9-13", "WIN") === "13-9" && faceitOwnScore("13-9", "LOSS") === "9-13" && faceitOwnScore("9-13", null) === "9-13");

  // History pages: 50 at a time up to the limit, one retry after a 429.
  const realFetch = globalThis.fetch;
  const realKey = process.env.FACEIT_API_KEY;
  process.env.FACEIT_API_KEY = "test";
  const offsets: string[] = [];
  let limited = true;
  globalThis.fetch = (async (input: string | URL | Request) => {
    if (limited) {
      limited = false;
      return new Response("", { status: 429, headers: { "retry-after": "0.01" } });
    }
    const url = new URL(String(input));
    const offset = Number(url.searchParams.get("offset"));
    offsets.push(`${offset}+${url.searchParams.get("limit")}`);
    const n = Math.max(0, Math.min(Number(url.searchParams.get("limit")), 170 - offset));
    return Response.json({ items: Array.from({ length: n }, (_, i) => ({ match_id: String(offset + i) })) });
  }) as typeof fetch;
  try {
    const history = await getMatchHistory("p", 100);
    check("FACEIT history: next pages, 100 matches, retried after 429",
      history.length === 100 && new Set(history.map((m) => m.match_id)).size === 100 && offsets.join() === "0+50,50+50");
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.FACEIT_API_KEY;
    else process.env.FACEIT_API_KEY = realKey;
  }
  check("extension match row: demo resource kept, nothing downloaded", row.demoStatus === "AVAILABLE" && row.date.getTime() === 1_760_000_000_000);
  const root = process.cwd();
  check("room page exists", existsSync(join(root, "src/app/(dashboard)/faceit/room/[matchId]/page.tsx")));
  check("room page needs login (middleware)", readFileSync(join(root, "src/middleware.ts"), "utf8").includes('"/faceit/:path*"'));
  const roomPage = readFileSync(join(root, "src/app/(dashboard)/faceit/room/[matchId]/page.tsx"), "utf8");
  check("room page never queues a download", !/enqueue|faceitDemoDownload|\/download/.test(roomPage));

  // ─── 7. Extension ────────────────────────────────────────
  const ext = join(root, "extension");
  const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
  check("manifest v3", manifest.manifest_version === 3);
  check("only the storage permission, no host permissions", JSON.stringify(manifest.permissions) === '["storage"]' && !manifest.host_permissions);
  check("content script only on faceit.com", JSON.stringify(manifest.content_scripts[0].matches) === '["https://www.faceit.com/*"]');
  check("Firefox id set", !!manifest.browser_specific_settings?.gecko?.id);
  const referenced: string[] = [
    ...Object.values(manifest.icons as Record<string, string>),
    ...manifest.content_scripts.flatMap((c: { js: string[]; css: string[] }) => [...c.js, ...c.css]),
    manifest.options_ui.page,
    ...manifest.web_accessible_resources.flatMap((w: { resources: string[] }) => w.resources),
  ];
  const missing = referenced.filter((f) => !existsSync(join(ext, f)));
  check(`every file in the manifest exists${missing.length ? `: ${missing.join(", ")}` : ""}`, missing.length === 0);

  const pl = JSON.parse(readFileSync(join(ext, "_locales/pl/messages.json"), "utf8")) as Record<string, { message: string }>;
  const en = JSON.parse(readFileSync(join(ext, "_locales/en/messages.json"), "utf8")) as Record<string, { message: string }>;
  check("PL and EN messages have the same keys", JSON.stringify(Object.keys(pl).sort()) === JSON.stringify(Object.keys(en).sort()));
  const sources = ["manifest.json", "content.js", "elo.js", "options.html", "options.js"].map((f) => readFileSync(join(ext, f), "utf8")).join("\n");
  const used = new Set([
    ...[...sources.matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]),
    ...[...sources.matchAll(/data-i18n="(\w+)"/g)].map((m) => m[1]),
    ...[...sources.matchAll(/getMessage\("(\w+)"/g)].map((m) => m[1]),
    ...[...sources.matchAll(/message\("(\w+)"/g)].map((m) => m[1]),
  ]);
  const undefinedKeys = [...used].filter((k) => !pl[k]);
  check(`every message used is defined${undefinedKeys.length ? `: ${undefinedKeys.join(", ")}` : ""}`, used.size > 5 && undefinedKeys.length === 0);
  check("extension name ≤ 45 characters (Chrome / Firefox limit)", pl.extName.message.length <= 45 && en.extName.message.length <= 45);
  check("description ≤ 132 characters (Chrome limit)", pl.extDescription.message.length <= 132 && en.extDescription.message.length <= 132);

  const sandbox: { CS2A?: { roomMatchId(h: string): string | null; analyzeUrl(a: string, id: string): string; normalizeAppUrl(u: string): string | null; DEFAULT_APP_URL: string } } & Record<string, unknown> = { URL };
  vm.runInNewContext(readFileSync(join(ext, "lib/room.js"), "utf8"), sandbox);
  const cs2a = sandbox.CS2A!;
  const id = "1-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  check("room link → match id", cs2a.roomMatchId(`https://www.faceit.com/pl/cs2/room/${id}`) === id);
  check("room link with /scoreboard and query", cs2a.roomMatchId(`https://www.faceit.com/en/cs2/room/${id.toUpperCase()}/scoreboard?x=1`) === id);
  check("room link without language", cs2a.roomMatchId(`https://www.faceit.com/cs2/room/${id}`) === id);
  check("not a room: profile, other host, other game", [
    "https://www.faceit.com/pl/players/someone",
    `https://evil.example/pl/cs2/room/${id}`,
    `https://www.faceit.com/pl/csgo/room/${id}`,
    `http://www.faceit.com/pl/cs2/room/${id}`,
  ].every((h) => cs2a.roomMatchId(h) === null));
  check("button opens the app's room page", cs2a.analyzeUrl("http://localhost:3000/", id) === `http://localhost:3000/faceit/room/${id}`);
  check("app address with a path kept", cs2a.analyzeUrl("https://cs2.example/app", id) === `https://cs2.example/app/faceit/room/${id}`);
  check("bad app address falls back to localhost", cs2a.analyzeUrl("javascript:alert(1)", id) === `${cs2a.DEFAULT_APP_URL}/faceit/room/${id}`);
  check("app address must be http(s)", cs2a.normalizeAppUrl("ftp://x") === null && cs2a.normalizeAppUrl("https://u:p@x.example") === null);

  // ─── 8. Extension: peak ELO per season ──────────────────
  type EloApi = {
    parseSeasonList(j: unknown): { id: string; number: number; from: number | null; to: number | null; active: boolean }[] | null;
    currentSeason(s: unknown, eloNow: number): { id: string; number: number } | null;
    roomEloCurrent(j: unknown, seasons: unknown, now: number): boolean;
    seasonNumberNow(seasons: unknown, now: number): number | null;
    parsePlayerSeasons(j: unknown): Record<string, { peak: number | null; end: number | null; matches: number }> | null;
    historyPeak(pages: unknown[], from: number | null): { peak: number | null; matches: number; complete: boolean };
    needsMoreHistory(page: unknown, from: number | null, n: number): boolean;
    pastSeasonsCached(entry: unknown, seasons: unknown, eloNow: number): boolean;
    summarize(seasons: unknown, per: unknown, live: unknown, roomElo: number | null, eloNow: number): { rows: { number: number; peak: number | null; current: boolean; approx: boolean; matches: number }[]; current: { number: number; peak: number | null } | null; best: { number: number; peak: number } | null };
    parseRoom(j: unknown): { team: string; players: { id: string; nickname: string; elo: number | null }[] }[];
    nextDelayMs(status: number, get: (h: string) => string | null): number;
    HISTORY_PARALLEL: number;
    createGate(max: number): { enter(): Promise<void>; leave(): void; busy(): number; waiting(): number };
    historyUrl(id: string, page: number): string;
    userIdOf(j: unknown): string | null;
    normalizeSharedUrl(u: string): string | null;
    sharedUrlFor(u: string): string | null;
    formRows(page: unknown): { k: number; d: number }[];
    recentForm(rows: unknown, n: number): { matches: number; kills: number; kd: number | null; kr: number | null; adr: number | null; hs: number | null; winRate: number } | null;
    formWindow(v: unknown): number | null;
    formatStat(v: number | null, digits: number): string;
    parseRatings(json: unknown): { matches: number; rating: number | null; swing: number | null } | null;
    formGrade(key: string, v: number | null): string;
    formatSwing(v: number | null): string;
    matchRoundsUrl(id: string): string;
    sharedReadUrl(base: string, ids: string[]): string;
    sharedToPerSeason(entry: unknown, seasons: unknown, now: number): Record<string, { peak: number | null; end: number | null }> | null;
    sharedSubmission(id: string, per: unknown, seasons: unknown, now: number): { playerId: string; active: number; seasons: Record<string, { peak: number; end?: number; matches?: number }> } | null;
    playerSeasonsUrl(id: string): string;
    CACHE_VERSION: number;
  };
  const eloBox: { CS2A_ELO?: EloApi } & Record<string, unknown> = { URL };
  vm.runInNewContext(readFileSync(join(ext, "lib/elo.js"), "utf8"), eloBox);
  const E = eloBox.CS2A_ELO!;
  // Shapes recorded from www.faceit.com on 2026-12-07 (trimmed).
  const seasonList = E.parseSeasonList({ payload: { cs2: { seasons: [
    { seasonId: "s8", number: 8, from: "2026-04-22T11:00:00Z", to: "2026-08-04T11:00:00Z" },
    { seasonId: "s7", number: 7, from: "2025-11-19T12:00:00Z", to: "2026-04-21T11:00:00Z" },
    { seasonId: "s9", number: 9, from: "2026-08-05T11:00:00Z", to: "2026-12-08T16:00:00Z", active: true },
    { seasonId: "s10", number: 10, from: "2026-12-09T12:00:00Z" },
  ] } } })!;
  const eloNow = Date.parse("2026-12-07T20:00:00Z");
  check("season list sorted oldest first", seasonList.map((s) => s.number).join() === "7,8,9,10");
  check("current season = the active one", E.currentSeason(seasonList, eloNow)?.number === 9);
  check("current season by dates when none is marked active", E.currentSeason(seasonList.map((s) => ({ ...s, active: false })), Date.parse("2026-12-10T00:00:00Z"))?.number === 10);
  check("bad season payload → null", E.parseSeasonList({ payload: {} }) === null && E.parsePlayerSeasons(null) === null);
  // Between seasons (live on 2026-12-08 after 16:00Z): S9 has ended, S10 starts the next day, nothing is marked active.
  const gapNow = Date.parse("2026-12-08T20:00:00Z");
  check("between seasons no season is current, even one still marked active after its end", E.currentSeason(seasonList.map((s) => ({ ...s, active: false })), gapNow) === null && E.currentSeason(seasonList, gapNow) === null);
  const roomJson = (state: string, createdAt: string, finishedAt?: string) => ({ payload: { state, status: state, createdAt, ...(finishedAt ? { finishedAt } : {}) } });
  check("room ELO counts in a live room created this season", E.roomEloCurrent(roomJson("ONGOING", "2026-12-07T19:00:00Z"), seasonList, eloNow) && E.roomEloCurrent(roomJson("VOTING", "2026-12-07T19:58:00Z"), seasonList, eloNow));
  check("room ELO from a finished room is the ELO back then, not now", !E.roomEloCurrent(roomJson("FINISHED", "2026-12-07T19:00:00Z", "2026-12-07T19:40:00Z"), seasonList, eloNow) && !E.roomEloCurrent(roomJson("CANCELLED", "2026-12-07T19:00:00Z"), seasonList, eloNow));
  check("room ELO counts for no season between seasons, nor from a room older than the season", !E.roomEloCurrent(roomJson("ONGOING", "2026-12-08T19:00:00Z"), seasonList, gapNow) && !E.roomEloCurrent(roomJson("ONGOING", "2026-12-09T11:30:00Z"), seasonList, Date.parse("2026-12-09T12:30:00Z")) && !E.roomEloCurrent({ payload: { teams: {} } }, seasonList, eloNow) && !E.roomEloCurrent(null, seasonList, eloNow));
  const per = E.parsePlayerSeasons({ payload: { id: "p", game: "cs2", cs2: { seasons: [
    { season_id: "s7", matches: 317, wins: 202, elo_start: 4816, elo_end: 5012, elo_highest: 5105, is_calibrating: false },
    { season_id: "s8", matches: 160, wins: 122, elo_start: 3935, elo_end: 5492, elo_highest: 5513, is_calibrating: false },
    { season_id: "s9", matches: 150, wins: 100, elo_start: 4483, elo_end: 5299, elo_highest: 5310, is_calibrating: false },
  ] } } })!;
  check("player seasons: peak = elo_highest", per.s8.peak === 5513 && per.s7.end === 5012 && per.s9.matches === 150);
  const s9from = seasonList.find((s) => s.number === 9)!.from;
  const hist = [
    { date: Date.parse("2026-12-06T20:00:00Z"), elo: "5299", gameMode: "5v5" },
    { date: Date.parse("2026-12-05T20:00:00Z"), elo: "5329", gameMode: "5v5" },
    { date: Date.parse("2026-12-04T20:00:00Z"), elo: "9999", gameMode: "wingman" },
    { date: Date.parse("2026-07-01T20:00:00Z"), elo: "5600", gameMode: "5v5" },
  ];
  const live = E.historyPeak([hist], s9from);
  check("history peak only counts this season's 5v5 matches", live.peak === 5329 && live.matches === 2 && live.complete);
  const fullPage = Array.from({ length: 100 }, (_, i) => ({ date: Date.parse("2026-12-01T00:00:00Z") - i * 3_600_000, elo: String(3000 + i), gameMode: "5v5" }));
  check("a full page inside the season asks for the next page", E.needsMoreHistory(fullPage, s9from, 1) && !E.needsMoreHistory(fullPage, s9from, 3) && !E.needsMoreHistory(hist, s9from, 1));
  check("history cut before the season start → peak is a lower bound", E.historyPeak([fullPage], s9from).complete === false);
  check("history uses only the sizes FACEIT's firewall lets through", /[?&]size=100$/.test(E.historyUrl("p", 0)) && /page=2/.test(E.historyUrl("p", 2)));
  check("seasons URL is FACEIT's statistics API", E.playerSeasonsUrl("a b") === "https://www.faceit.com/api/statistics/v1/cs2/players/a%20b/seasons");
  const sum = E.summarize(seasonList, per, live, 5299, eloNow);
  check("summary: newest season first, announced season left out", sum.rows.map((r) => r.number).join() === "9,8,7");
  check("summary: current peak = max(seasons API, history, room)", sum.current?.peak === 5329);
  check("summary: best season peak across all seasons", sum.best?.number === 8 && sum.best.peak === 5513);
  const loading = E.summarize(seasonList, null, E.historyPeak([fullPage], s9from), 3100, eloNow);
  check("while older seasons load, the current season shows at once (≥ when cut)", loading.rows.length === 1 && loading.current?.peak === 3100 && loading.rows[0].approx);
  check("no data at all → no best peak", E.summarize(seasonList, null, null, null, eloNow).best === null);
  const oldRoom = E.summarize(seasonList, per, live, null, eloNow);
  check("without the room ELO (old room) the current peak comes from the history and seasons API only", oldRoom.current?.peak === 5329 && oldRoom.best?.peak === 5513);
  const gap = E.summarize(seasonList, per, live, null, gapNow);
  check("between seasons: no current row, S9 shown as finished, no row for S10", gap.current === null && gap.rows.map((r) => r.number).join() === "9,8,7" && gap.rows[0].peak === 5310);
  check("between seasons the shared cache treats the next season as the running one", E.seasonNumberNow(seasonList, gapNow) === 10 && E.seasonNumberNow(seasonList, eloNow) === 9 && E.seasonNumberNow([], gapNow) === null);
  check("cache fetched during S9 is refreshed once S9 has ended (its final peak), kept when fetched after", !E.pastSeasonsCached({ v: E.CACHE_VERSION, ts: eloNow, currentId: "s9", seasons: per }, seasonList, gapNow) && E.pastSeasonsCached({ v: E.CACHE_VERSION, ts: gapNow, currentId: null, seasons: per }, seasonList, gapNow + 1000));
  check("finished seasons cached for good", E.pastSeasonsCached({ v: E.CACHE_VERSION, ts: 0, currentId: "s9", seasons: per }, seasonList, eloNow));
  check("cache from an ended season is refreshed (its final peak)", !E.pastSeasonsCached({ v: E.CACHE_VERSION, ts: eloNow, currentId: "s8", seasons: per }, seasonList, eloNow));
  check("old cache version refreshed", !E.pastSeasonsCached({ v: 0, ts: eloNow, currentId: "s9", seasons: per }, seasonList, eloNow));
  check("player without seasons asked again after a day", E.pastSeasonsCached({ v: E.CACHE_VERSION, ts: eloNow - 3_600_000, empty: true, seasons: {} }, seasonList, eloNow) && !E.pastSeasonsCached({ v: E.CACHE_VERSION, ts: eloNow - 2 * 86_400_000, empty: true, seasons: {} }, seasonList, eloNow));
  const room = E.parseRoom({ payload: { teams: {
    faction1: { name: "team_a", roster: [{ id: "a1", nickname: "A", elo: 3532 }, { id: 5 }] },
    faction2: { name: "team_b", roster: [{ id: "b1", nickname: "B", elo: 4303 }] },
  } } });
  check("room: both teams, players with id + nickname + ELO", room.length === 2 && room[0].players.length === 1 && room[1].players[0].elo === 4303);
  const hdr = (h: Record<string, string>) => (name: string) => h[name] ?? null;
  check("rate limit: budget left → short gap", E.nextDelayMs(200, hdr({ "ratelimit-remaining": "3", "ratelimit-reset": "12" })) < 1000);
  check("rate limit: budget gone → wait for the window", E.nextDelayMs(200, hdr({ "ratelimit-remaining": "0", "ratelimit-reset": "12" })) >= 12_000);
  check("rate limit: 429 honours Retry-After", E.nextDelayMs(429, hdr({ "retry-after": "7" })) === 7000);
  check("rate limit: wait capped at a minute", E.nextDelayMs(200, hdr({ "ratelimit-remaining": "0", "ratelimit-reset": "900" })) === 60_000);
  check("rate limit: 429 without any header (edge burst) → retry in a few seconds, not a minute", E.nextDelayMs(429, hdr({})) === 5000);
  const gate = E.createGate(2);
  const entered: string[] = [];
  const tick = () => new Promise((r) => setImmediate(r));
  for (const id of ["p1", "p2", "p3", "p4"]) void gate.enter().then(() => entered.push(id));
  await tick();
  check("history gate: only the first two of four go out at once", entered.join() === "p1,p2" && gate.busy() === 2 && gate.waiting() === 2);
  gate.leave();
  await tick();
  check("history gate: a finished request lets the next waiting one in, in arrival order", entered.join() === "p1,p2,p3" && gate.busy() === 2 && gate.waiting() === 1);
  gate.leave();
  gate.leave();
  gate.leave();
  await tick();
  check("history gate: all done → nothing in flight, nothing waiting", entered.join() === "p1,p2,p3,p4" && gate.busy() === 0 && gate.waiting() === 0);
  gate.leave();
  check("history gate: an extra leave never goes below zero", gate.busy() === 0);
  check("history gate: at most 4 history requests in flight (ten players × three pages at once got edge 429s on FACEIT)", E.HISTORY_PARALLEL === 4);
  check("player id by nickname (fallback for the seasons call)", E.userIdOf({ result: "OK", payload: { id: "e5e8e2a6-d716-4493-b949-e16965f41654", nickname: "x" } }) === "e5e8e2a6-d716-4493-b949-e16965f41654" && E.userIdOf({ errors: [{ code: "err_nf0" }] }) === null && E.userIdOf({ payload: { id: "../x" } }) === null);

  // ─── 9. Shared peak cache: extension side + Worker logic ─
  check("shared cache address: https only (http for localhost), no query", E.normalizeSharedUrl("https://x.workers.dev/") === "https://x.workers.dev" && E.normalizeSharedUrl("http://evil.example") === null && E.normalizeSharedUrl("http://localhost:8787") === "http://localhost:8787" && E.normalizeSharedUrl("https://x.dev/?a=1") === null && E.normalizeSharedUrl("") === null);
  const histRows = [
    { gameMode: "5v5", i6: "21", i8: "23", i12: "29", i13: "12", c10: "88.8", i10: "1" },
    { gameMode: "5v5", i6: "30", i8: "10", i12: "21", i13: "15", c10: "120", i10: "0" },
    { gameMode: "1v1", i6: "16", i8: "2", i12: "16", i13: "16", c10: "100", i10: "1" },
    { gameMode: "5v5", i10: "1" },
  ];
  const form = E.recentForm(E.formRows(histRows), 30)!;
  check("form: 5v5 played matches only", E.formRows(histRows).length === 2);
  check("form: K/D and K/R from totals, ADR weighted by rounds", form.matches === 2 && Math.abs(form.kd! - 51 / 33) < 1e-9 && Math.abs(form.kr! - 51 / 50) < 1e-9 && Math.abs(form.adr! - (88.8 * 29 + 120 * 21) / 50) < 1e-9);
  check("form: kills per match, HS% from headshots, win rate", form.kills === 25.5 && Math.abs(form.hs! - (27 / 51) * 100) < 1e-9 && form.winRate === 50);
  check("form: window cuts the newest N", E.recentForm(E.formRows(histRows), 1)!.matches === 1 && E.recentForm([], 30) === null);
  check("form: views 30/60/100, anything else = peak", E.formWindow("form60") === 60 && E.formWindow("form45") === null && E.formWindow("peak") === null && E.formatStat(null, 2) === "–" && E.formatStat(1.234, 2) === "1.23");
  const ratings = E.parseRatings({ payload: { cs2: { matchRounds: [{ gameMode: "5v5", faceitRating: 1.2, faceitRoundSwingAvg: 0.03 }, { gameMode: "5v5", faceitRating: 0.8, faceitRoundSwingAvg: -0.01 }, { gameMode: "2v2", faceitRating: 3 }] } } })!;
  check("ratings: FACEIT rating and swing averaged over 5v5 matches", ratings.matches === 2 && Math.abs(ratings.rating! - 1) < 1e-9 && Math.abs(ratings.swing! - 0.01) < 1e-9 && E.parseRatings({}) === null);
  // The live answer (2026-12-08): payload.cs2.match_rounds[] in snake_case, with BO3 maps as separate rows.
  const snake = E.parseRatings({ payload: { id: "p1", game: "cs2", next_offset_token: "2026-07-31T19:46:26Z_1", cs2: { match_rounds: [
    { game_mode: "5v5", match_id: "1-a", match_round_number: 1, map: "de_nuke", faceit_rating: 1.6, faceit_round_swing_avg: 0.08 },
    { game_mode: "5v5", match_id: "1-a", match_round_number: 2, map: "de_mirage", faceit_rating: 0.4, faceit_round_swing_avg: -0.04 },
    { game_mode: "2v2", faceit_rating: 3, faceit_round_swing_avg: 0.5 },
    { game_mode: "5v5", faceit_rating: null, faceit_round_swing_avg: null },
  ] } } })!;
  check("ratings: snake_case match_rounds (the live FACEIT answer) are read", snake.matches === 2 && Math.abs(snake.rating! - 1) < 1e-9 && Math.abs(snake.swing! - 0.02) < 1e-9);
  check("ratings: an answer without rows gives no rating, not a crash", E.parseRatings({ payload: { cs2: { match_rounds: [] } } })!.rating === null && E.parseRatings({ payload: { cs2: {} } }) === null);
  check("ratings: only the limit=30 form FACEIT accepts", E.matchRoundsUrl("p1").endsWith("/match-rounds?limit=30"));
  check("form colours: green at/above good, red below bad, neutral between", E.formGrade("kd", 1.1) === "good" && E.formGrade("kd", 0.89) === "bad" && E.formGrade("kd", 1) === "" && E.formGrade("swing", -0.03) === "bad" && E.formGrade("adr", null) === "");
  // FACEIT's own rating steps (FaceitRating component): < 0.90 red, 0.90–1.29 neutral, 1.30–1.79 green, from 1.80 "high impact"
  check("rating colours follow FACEIT: red below 0.90, green from 1.30, high impact from 1.80", E.formGrade("rating", 0.89) === "bad" && E.formGrade("rating", 0.9) === "" && E.formGrade("rating", 1.17) === "" && E.formGrade("rating", 1.2999) === "" && E.formGrade("rating", 1.3) === "good" && E.formGrade("rating", 1.79) === "good" && E.formGrade("rating", 1.8) === "high" && E.formGrade("rating", 2.4) === "high");
  // FaceitRatingSwing: below -1% red, from +15% green; a FACEIT scoreboard showed -1.00% neutral, -1.48% red, +5.49% neutral
  check("swing colours follow FACEIT: red below -1%, green from +15%", E.formGrade("swing", -0.01) === "" && E.formGrade("swing", -0.0148) === "bad" && E.formGrade("swing", 0.0549) === "" && E.formGrade("swing", 0.1499) === "" && E.formGrade("swing", 0.15) === "good");
  check("only the rating has a high-impact step", E.formGrade("kd", 5) === "good" && E.formGrade("swing", 0.5) === "good" && E.formGrade("adr", 200) === "good");
  check("swing shown as signed %", E.formatSwing(0.0312) === "+3.1%" && E.formatSwing(-0.01) === "-1.0%" && E.formatSwing(null) === "–");
  check("shared cache: empty setting = project Worker, off = disabled, else the typed https address", E.sharedUrlFor("") === "https://cs2a-peak-cache.cs2a-peak-cache.workers.dev" && E.sharedUrlFor(" OFF ") === null && E.sharedUrlFor("https://x.dev/") === "https://x.dev" && E.sharedUrlFor("http://evil.example") === null);
  check("shared read: one call for the room", E.sharedReadUrl("https://x.dev", ["a", "b"]) === "https://x.dev/v1/peaks?ids=a,b");
  const sub = E.sharedSubmission("p1", per, seasonList, eloNow)!;
  check("submission: finished seasons only, by number", sub.active === 9 && JSON.stringify(Object.keys(sub.seasons)) === '["7","8"]' && sub.seasons["8"].peak === 5513 && sub.seasons["8"].end === 5492);
  const fromShared = E.sharedToPerSeason({ upTo: 8, seasons: sub.seasons, ts: 1 }, seasonList, eloNow)!;
  check("shared entry → per-season peaks (current season left to the history)", fromShared.s8.peak === 5513 && fromShared.s7.peak === 5105 && !fromShared.s9);
  check("shared entry from before the last season ended is ignored", E.sharedToPerSeason({ upTo: 7, seasons: sub.seasons }, seasonList, eloNow) === null);
  const gapSub = E.sharedSubmission("p1", per, seasonList, gapNow)!;
  check("between seasons S9 is finished: submitted with active 10", gapSub.active === 10 && JSON.stringify(Object.keys(gapSub.seasons)) === '["7","8","9"]' && gapSub.seasons["9"].peak === 5310 && gapSub.seasons["9"].matches === 150);
  check("between seasons a shared entry up to S9 is used, one up to S8 is stale", E.sharedToPerSeason({ upTo: 9, seasons: gapSub.seasons }, seasonList, gapNow)?.s9?.peak === 5310 && E.sharedToPerSeason({ upTo: 8, seasons: sub.seasons }, seasonList, gapNow) === null);
  const W = (await import("../cloudflare/peak-cache/src/logic.js")) as {
    parseIds(p: string | null): string[] | null;
    validateSubmission(b: unknown): { error?: string; playerId?: string; upTo?: number; seasons?: Record<string, { peak: number }> };
    applySubmission(stored: unknown, cands: unknown, sub: unknown, voter: string, now: number): { action: string; stored?: { upTo: number; seasons: Record<string, { peak: number }> }; candidates?: { voters: string[] }[] };
    bestCandidate(cands: unknown, now: number): { upTo: number; seasons: Record<string, { peak: number }>; unconfirmed: boolean } | null;
    MAX_CANDIDATES: number;
  };
  const pid = "e5e8e2a6-d716-4493-b949-e16965f41654";
  check("worker: ids parsed, at most 10, all uuids", W.parseIds(`${pid},${pid.toUpperCase()}`)?.length === 1 && W.parseIds("x") === null && W.parseIds(Array(11).fill(0).map((_, i) => pid.slice(0, -2) + String(i).padStart(2, "0")).join(",")) === null);
  const goodSub = W.validateSubmission({ playerId: pid, active: 9, seasons: { "8": { peak: 5513, end: 5492, matches: 160 }, "9": { peak: 5329 } } });
  check("worker: valid submission keeps finished seasons only", !goodSub.error && goodSub.upTo === 8 && JSON.stringify(Object.keys(goodSub.seasons!)) === '["8"]');
  check("worker: rejects fakeSub-looking values", [
    { playerId: "x", active: 9, seasons: {} },
    { playerId: pid, active: 9, seasons: { "8": { peak: 99999 } } },
    { playerId: pid, active: 9, seasons: { "8": { peak: 3000, end: 3500 } } },
    { playerId: pid, active: 9, seasons: { "08": { peak: 3000 } } },
    { playerId: pid, active: 9, seasons: { "8": { peak: 3000.5 } } },
    { playerId: pid, active: 1000, seasons: {} },
  ].every((b) => !!W.validateSubmission(b).error));
  const t0 = 1_800_000_000_000;
  const firstSub = W.applySubmission(null, null, goodSub, "ipA", t0);
  check("worker: one sender → pending, nothing readable", firstSub.action === "pending" && !firstSub.stored);
  const againSub = W.applySubmission(null, firstSub.candidates, goodSub, "ipA", t0);
  check("worker: the same sender twice doesn't confirm", againSub.action === "pending" && !againSub.stored);
  const secondSub = W.applySubmission(null, firstSub.candidates, goodSub, "ipB", t0);
  check("worker: two senders with the same data → confirmed", secondSub.action === "confirmed" && secondSub.stored?.seasons["8"].peak === 5513 && secondSub.candidates?.length === 0);
  check("worker: known data isn't written againSub", W.applySubmission(secondSub.stored, [], goodSub, "ipC", t0).action === "known");
  const fakeSub = W.validateSubmission({ playerId: pid, active: 9, seasons: { "8": { peak: 6000 } } });
  const f1 = W.applySubmission(secondSub.stored, [], fakeSub, "ipX", t0);
  check("worker: a different (fakeSub) version from one sender stays pending", f1.action === "pending" && !f1.stored);
  let cands = f1.candidates;
  for (let i = 0; i < W.MAX_CANDIDATES; i++) cands = W.applySubmission(secondSub.stored, cands, W.validateSubmission({ playerId: pid, active: 9, seasons: { "8": { peak: 4000 + i } } }), "ipY", t0).candidates ?? cands;
  check("worker: at most a few versions wait per player", W.applySubmission(secondSub.stored, cands, W.validateSubmission({ playerId: pid, active: 9, seasons: { "8": { peak: 4500 } } }), "ipZ", t0).action === "full");
  const s10 = W.validateSubmission({ playerId: pid, active: 10, seasons: { "8": { peak: 5513, end: 5492, matches: 160 }, "9": { peak: 5340, end: 5300 } } });
  const n1 = W.applySubmission(secondSub.stored, [], s10, "ipA", t0);
  const n2 = W.applySubmission(secondSub.stored, n1.candidates, s10, "ipB", t0);
  check("worker: after a season ends the new picture replaces the old", n2.action === "confirmed" && n2.stored?.upTo === 9 && n2.stored.seasons["9"].peak === 5340 && n2.stored.seasons["8"].peak === 5513);
  const peakOnly = W.validateSubmission({ playerId: pid.replace("e5", "f5"), active: 9, seasons: { "8": { peak: 5513 } } });
  const rich = W.validateSubmission({ playerId: pid.replace("e5", "f5"), active: 9, seasons: { "8": { peak: 5513, end: 5492, matches: 160 } } });
  const m1 = W.applySubmission(null, null, peakOnly, "ipA", t0);
  const m2 = W.applySubmission(null, m1.candidates, rich, "ipB", t0);
  check("worker: a peak-only client and a full client confirm each other, extras kept", m2.action === "confirmed" && (m2.stored?.seasons["8"] as { end?: number }).end === 5492);
  const served = W.bestCandidate(firstSub.candidates, t0);
  check("worker: an unconfirmed player is served from the candidate, marked", served?.unconfirmed === true && served.seasons["8"].peak === 5513 && W.bestCandidate(null, t0) === null);
  check("worker: the candidate with more senders wins, expired ones are dropped", W.bestCandidate([{ fp: "a", voters: ["x"], sub: { upTo: 8, seasons: { "8": { peak: 1 } } }, ts: t0 }, { fp: "b", voters: ["x", "y"], sub: { upTo: 8, seasons: { "8": { peak: 2 } } }, ts: t0 - 1 }], t0)?.seasons["8"].peak === 2 && W.bestCandidate(firstSub.candidates, t0 + 31 * 864e5) === null);
  check("extension: an unconfirmed shared entry isn't treated as cached", !E.pastSeasonsCached({ v: E.CACHE_VERSION, ts: 0, currentId: "s9", unconfirmed: true, seasons: per }, seasonList, eloNow));
  const workerSrc = readFileSync(join(root, "cloudflare/peak-cache/src/index.js"), "utf8");
  check("worker never calls FACEIT and only allows faceit.com pages", !/faceit\.com\/api|open\.faceit/.test(workerSrc) && /ALLOWED_ORIGINS = new Set\(\["https:\/\/www\.faceit\.com"\]\)/.test(workerSrc));
  check("worker stores no raw IP (salted hash)", /SHA-256/.test(workerSrc) && !/put\([^)]*CF-Connecting-IP/.test(workerSrc));
  const eloSrc = readFileSync(join(ext, "elo.js"), "utf8");
  check("peak ELO never calls the official Data API key or a third-party site", !/open\.faceit\.com|Authorization|https?:\/\/(?!www\.faceit\.com|cs2a-peak-cache\.cs2a-peak-cache\.workers\.dev")/.test(readFileSync(join(ext, "lib/elo.js"), "utf8") + eloSrc));

  // ─── Report ──────────────────────────────────────────────
  let failedCount = 0;
  for (const [label, okay] of checks) {
    if (!okay) failedCount++;
    console.log(`${okay ? "✓" : "✗"} ${label}`);
  }
  console.log(`\n${checks.length - failedCount}/${checks.length} checks passed`);
  if (failedCount) process.exit(1);
}

void main();
