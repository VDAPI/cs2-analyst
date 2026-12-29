/**
 * Regression test for S18 (platform): Premier share codes, Valve replay
 * links, the Steam history walk, PL/EN and notification text.
 * Run: npm run test:platform
 *
 * 1. decodeShareCode() matches a known share code and round-trips with
 *    encodeShareCode(); malformed codes are rejected.
 * 2. parseReplayUrl() accepts only Valve replay servers (no SSRF), and
 *    replayUrlMatchId() ties a link to its share code.
 * 3. fetchNextShareCode() maps Steam's answers (200 / 202 / 412 / 429).
 * 4. PL and EN dictionaries have exactly the same keys; resolveLocale(),
 *    translate() and pluralForm().
 * 5. notificationView() renders "analysis ready / failed" in both languages.
 * 6. isAllowedPushEndpoint() only lets the browsers' push services through.
 *
 * No database, demo file or network needed.
 */
import { importState, importTab, isOpen, lineupCount } from "../src/lib/import/status";
import {
  decodeShareCode,
  encodeShareCode,
  extractShareCode,
  isShareCode,
  parseReplayUrl,
  replayUrlMatchId,
} from "@/lib/steam/share-code";
import { fetchNextShareCode, SteamHistoryError, AUTH_CODE_RE } from "@/lib/steam/match-history";
import { pl } from "@/lib/i18n/messages/pl";
import { en } from "@/lib/i18n/messages/en";
import { resolveLocale } from "@/lib/i18n/config";
import { createT, pluralForm, translate } from "@/lib/i18n/translate";
import { notificationView } from "@/lib/notifications/text";
import { playerScore } from "@/lib/match-score";
import { isAllowedPushEndpoint } from "@/lib/notifications/push-endpoint";
import { navGroups, menuGroups, dailyItems, accountItems, activeGroupId, mobilePrimaryHrefs } from "@/components/layout/nav-items";
import {
  formatDate,
  formatDateTime,
  formatDuration,
  formatHSPercent,
  formatKD,
  formatShortDate,
  mapDisplayName,
  tickToTime,
  weaponDisplayName,
} from "@/lib/utils/formatters";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "string" ? [`${prefix}${k}`] : keys(v as object, `${prefix}${k}.`)
  );
}

async function main() {
  // ─── 1. Share codes ────────────────────────────────────
  const code = "CSGO-GADqf-jjyJ8-cSP2r-smZRo-TO2xK";
  const d = decodeShareCode(code);
  check("share code → match id", d.matchId === "3230642215713767580");
  check("share code → outcome id", d.outcomeId === "3230647599455273103");
  check("share code → tv port", d.tvPort === 55788);
  check("encode(decode(code)) === code", encodeShareCode(d) === code);

  const synthetic = { matchId: "18446744073709551615", outcomeId: "1", tvPort: 0 };
  check("uint64 max round-trips", decodeShareCode(encodeShareCode(synthetic)).matchId === synthetic.matchId);

  check("rejects bad alphabet (0, l, I)", !isShareCode("CSGO-GADqf-jjyJ8-cSP2r-smZRo-TO2x0"));
  check("rejects wrong group count", !isShareCode("CSGO-GADqf-jjyJ8-cSP2r-smZRo"));
  check("extracts a code from a steam:// link", extractShareCode(`steam://rungame/730/76561202255233023/+csgo_download_match%20${code}`) === code);
  check("extracts a code with whitespace", extractShareCode(`  ${code}\n`) === code);
  check("extract returns null for junk", extractShareCode("hello") === null);
  let threw = false;
  try {
    decodeShareCode("CSGO-xxxxx");
  } catch {
    threw = true;
  }
  check("decode throws on malformed code", threw);

  // ─── 2. Replay links ───────────────────────────────────
  const link = "http://replay183.valve.net/730/003230642215713767580_1094658064.dem.bz2";
  check("accepts a Valve replay link", parseReplayUrl(link) === link);
  check("accepts https", parseReplayUrl(link.replace("http:", "https:")) !== null);
  check("rejects other hosts", parseReplayUrl("http://evil.example/730/1_2.dem.bz2") === null);
  check("rejects look-alike hosts", parseReplayUrl("http://replay1.valve.net.evil.example/730/1_2.dem.bz2") === null);
  check("rejects internal hosts", parseReplayUrl("http://169.254.169.254/730/1_2.dem.bz2") === null);
  check("rejects ports", parseReplayUrl("http://replay1.valve.net:8080/730/1_2.dem.bz2") === null);
  check("rejects credentials", parseReplayUrl("http://a:b@replay1.valve.net/730/1_2.dem.bz2") === null);
  check("rejects other paths", parseReplayUrl("http://replay1.valve.net/730/../etc/passwd") === null);
  check("rejects query strings", parseReplayUrl(`${link}?x=1`) === null);
  check("rejects file://", parseReplayUrl("file:///730/1_2.dem.bz2") === null);
  check("replay link → match id of the share code", replayUrlMatchId(link) === d.matchId);

  // ─── 3. Steam history walk ─────────────────────────────
  const args = { apiKey: "k", steamId: "76561198000000000", authCode: "AAAA-BBBBB-CCCC", knownCode: code };
  const reply = (status: number, body: unknown = {}) => async () => ({ status, json: async () => body });
  const next = "CSGO-AAAAA-BBBBB-CCCCC-DDDDD-EEEEE";
  check("200 → next code", (await fetchNextShareCode(args, reply(200, { result: { nextcode: next } }))) === next);
  check("200 with n/a → null", (await fetchNextShareCode(args, reply(200, { result: { nextcode: "n/a" } }))) === null);
  check("202 → no newer match", (await fetchNextShareCode(args, reply(202))) === null);
  const errorCode = async (status: number) => {
    try {
      await fetchNextShareCode(args, reply(status));
      return "none";
    } catch (err) {
      return err instanceof SteamHistoryError ? err.code : "other";
    }
  };
  check("412 → invalid_auth", (await errorCode(412)) === "invalid_auth");
  check("403 → invalid_auth", (await errorCode(403)) === "invalid_auth");
  let keyError = "";
  await fetchNextShareCode(args, async () => ({
    status: 403,
    json: async () => ({}),
    text: async () => "Access is denied. Please verify your <pre>key=</pre> parameter.",
  })).catch((err: unknown) => (keyError = err instanceof SteamHistoryError ? err.code : "other"));
  check("403 for the server's key is not the player's code", keyError === "no_api_key");
  check("429 → rate_limited", (await errorCode(429)) === "rate_limited");
  check("500 → steam_error", (await errorCode(500)) === "steam_error");
  let sentUrl = "";
  await fetchNextShareCode(args, async (url) => {
    sentUrl = url;
    return { status: 202, json: async () => ({}) };
  });
  check("request carries steamidkey and knowncode", sentUrl.includes("steamidkey=AAAA-BBBBB-CCCC") && sentUrl.includes(`knowncode=${code}`));
  check("auth code format", AUTH_CODE_RE.test("AB12-CD34E-FG56") && !AUTH_CODE_RE.test("AB12CD34EFG56"));

  // ─── 4. PL / EN ────────────────────────────────────────
  const plKeys = keys(pl).sort();
  const enKeys = keys(en).sort();
  check(`EN has every PL key (${plKeys.length})`, plKeys.every((k) => enKeys.includes(k)));
  check("EN has no extra keys", enKeys.every((k) => plKeys.includes(k)));
  const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
  const lookup = (o: object, k: string) =>
    k.split(".").reduce<unknown>((n, p) => (n as Record<string, unknown>)[p], o) as string;
  check(
    "EN keeps the same {placeholders}",
    plKeys.every((k) => placeholders(lookup(pl, k)) === placeholders(lookup(en, k)))
  );
  check("empty strings: none", [...plKeys.map((k) => lookup(pl, k)), ...enKeys.map((k) => lookup(en, k))].every((v) => v.trim().length > 0));

  check("cookie wins", resolveLocale("en", "pl-PL,pl;q=0.9") === "en");
  check("Accept-Language en-US → en", resolveLocale(undefined, "en-US,en;q=0.9") === "en");
  check("Accept-Language with q-values", resolveLocale(undefined, "de;q=0.9,en;q=0.8,pl;q=0.95") === "pl");
  check("unknown language → pl", resolveLocale("de", "de-DE") === "pl");
  check("translate interpolates", translate("en", "upload.statusUploading", { pct: 42 }) === "Uploading 42%");
  check("translate keeps unknown placeholders", translate("pl", "upload.addedOnly", { n: 2 }).includes("{max}"));
  check("plural pl: 1/3/5/12/22", ["one", "few", "many", "many", "few"].join() === [1, 3, 5, 12, 22].map((n) => pluralForm("pl", n)).join());
  check("plural en: 1/3", pluralForm("en", 1) === "one" && pluralForm("en", 3) === "many");

  // ─── 5. Notification text ──────────────────────────────
  const lost = {
    scoreCT: 13,
    scoreT: 9,
    players: [{ steamId: "me", team: "T" }, { steamId: "other", team: "CT" }],
  };
  check("notification score: the player's team first", playerScore(lost, "me") === "9:13" && playerScore(lost, "other") === "13:9");
  check("notification score: none when the player isn't recognised", playerScore(lost, null) === null && playerScore(lost, "x") === null);
  const done = notificationView(createT("pl"), {
    type: "ANALYSIS_DONE",
    matchId: "m1",
    data: { map: "de_mirage", score: "13:9" },
  });
  check("done → match link", done.url === "/matches/m1");
  check("done PL title", done.title === "Analiza gotowa");
  check("done body names the map and score", done.body.startsWith("Mirage 13:9"));
  const failed = notificationView(createT("en"), {
    type: "ANALYSIS_FAILED",
    matchId: null,
    data: { fileName: "pug.dem", failure: "damaged" },
  });
  check("failed → match list link", failed.url === "/matches");
  check("failed EN body", failed.title === "Analysis failed" && failed.body === "pug.dem: The file is damaged or incomplete. Download the demo again.");
  const unknown = notificationView(createT("en"), { type: "ANALYSIS_DONE", matchId: null, data: {} });
  check("no map or file → generic label, match list link", unknown.body.startsWith("Your match") && unknown.url === "/matches");

  // ─── 6. Push endpoints (no SSRF) ───────────────────────
  check("FCM endpoint allowed", isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"));
  check("Mozilla endpoint allowed", isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"));
  check("Windows endpoint allowed", isAllowedPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=abc"));
  check("Apple endpoint allowed", isAllowedPushEndpoint("https://web.push.apple.com/abc"));
  check("internal IP rejected", !isAllowedPushEndpoint("https://10.0.0.5/admin"));
  check("IPv6 literal rejected", !isAllowedPushEndpoint("https://[::1]/x"));
  check("custom port rejected", !isAllowedPushEndpoint("https://fcm.googleapis.com:8443/x"));
  check("http rejected", !isAllowedPushEndpoint("http://fcm.googleapis.com/x"));
  check("credentials rejected", !isAllowedPushEndpoint("https://u:p@fcm.googleapis.com/x"));
  check("lookalike host rejected", !isAllowedPushEndpoint("https://fcm.googleapis.com.evil.example/x"));
  check("suffix without dot rejected", !isAllowedPushEndpoint("https://evilpush.apple.com/x"));
  check("garbage rejected", !isAllowedPushEndpoint("not a url"));
  // ─── Add matches ───────────────────────────────────────
  {
    const up = (status: string, matchId: string | null = null, deletedAt: Date | null = null, error: string | null = null) => ({ status, matchId, deletedAt, error });
    const mate = { matchId: "m2", by: "Ola" };
    check("no upload → can be sent", importState(null).kind === "new");
    check("finished → own report", JSON.stringify(importState(up("COMPLETED", "m1"), mate)) === '{"kind":"done","href":"/report/m1"}');
    check("in flight → running, also when a teammate has it", importState(up("PARSING"), mate).kind === "running");
    check("failed → can be sent again", isOpen(importState(up("FAILED"))) && importState(up("FAILED")).kind === "failed");
    const gone = importState(up("FAILED", null, null, "The replay is no longer available on Valve's servers"));
    check("failed → says why", gone.kind === "failed" && gone.reason === "gone");
    check("deleted analysis → new", importState(up("COMPLETED", "m1", new Date())).kind === "new");
    const shared = importState(null, mate);
    check("teammate's analysis → team breakdown", shared.kind === "teammate" && shared.href === "/matches/m2/team");
    check("lineup counts the best represented team", lineupCount(["a", "b", "c", "d", "x"], [["a", "b", "c"], ["a", "b", "c", "d", "e"]]) === 4);
    check("two teammates are not a lineup", lineupCount(["a", "b", "x"], [["a", "b", "c"]]) === null && lineupCount([], [["a"]]) === null);
    check(
      "tabs: links with matches or a folder open the file tab",
      importTab({ faceit: "1" }, true) === "file" && importTab({ kind: "team" }, true) === "file" && importTab({ select: "1" }, false) === "faceit"
    );
    check("tabs: FACEIT first when linked", importTab({}, true) === "faceit" && importTab({}, false) === "file" && importTab({ tab: "premier" }, true) === "premier");
  }

  // ─── 7. Navigation categories ──────────────────────────
  {
    const hrefs = navGroups.flatMap((g) => g.items.map((i) => i.href));
    const screens = ["/matches", "/report", "/upload", "/training", "/clips", "/replay", "/heatmaps", "/grenades", "/lineups", "/economy", "/players", "/compare", "/friends", "/team", "/scouting", "/play-like-pro", "/billing"];
    const missing = screens.filter((h) => !hrefs.includes(h));
    check(`every screen is in a nav category${missing.length ? `: missing ${missing.join(", ")}` : ""}`, missing.length === 0);
    check("no screen is in two nav categories", new Set(hrefs).size === hrefs.length);
    check("nav category ids are unique", new Set(navGroups.map((g) => g.id)).size === navGroups.length);
    check("no nav category is empty", navGroups.every((g) => g.items.length > 0));
    check("mobile bottom bar items exist in the menu", mobilePrimaryHrefs.every((h) => hrefs.includes(h)));
    check("a nested page opens its category", activeGroupId("/lineups/abc") === navGroups.find((g) => g.items.some((i) => i.href === "/lineups"))?.id);
    check("a page outside the menu opens no category", activeGroupId("/admin") === undefined);
    const shown = [...dailyItems, ...menuGroups.flatMap((g) => g.items), ...accountItems(false)].map((i) => i.href);
    check("every nav category is shown in the menu, on top or in the account menu", shown.length === hrefs.length && hrefs.every((h) => shown.includes(h)));
    check("the admin panel is only in an admin's menu", accountItems(true).some((i) => i.href === "/admin") && !shown.includes("/admin"));
    const groupKeys = navGroups.map((g) => g.labelKey.split(".")[1] as keyof typeof pl.nav);
    check("every nav category has PL and EN labels", groupKeys.every((k) => !!pl.nav[k] && !!en.nav[k]));
  }

  // ─── 8. Formatters (dates in Polish time on any host) ──
  {
    // 23:30 UTC is already the next day in Warsaw (CEST and CET).
    check("formatDate uses Europe/Warsaw, not the host zone", formatDate("2026-10-12T23:30:00Z") === "13 paź 2026");
    check("formatShortDate drops the year", formatShortDate(new Date("2026-10-12T23:30:00Z")) === "13 paź");
    check("formatShortDate follows the language when asked", formatShortDate(new Date("2026-10-12T23:30:00Z"), "en") === "13 Oct");
    check("formatDateTime in winter time (UTC+1)", formatDateTime("2026-01-12T23:30:00Z") === "13 sty, 00:30");
    check("formatDuration pads seconds", formatDuration(65) === "1:05" && formatDuration(0) === "0:00" && formatDuration(3600) === "60:00");
    check("tickToTime: 64 tick default, 128 tick", tickToTime(64 * 75) === "1:15" && tickToTime(128 * 75, 128) === "1:15");
    check("tickToTime floors partial seconds", tickToTime(64 * 10 + 63) === "0:10");
    check("formatKD: no deaths shows kills", formatKD(7, 0) === "7.0" && formatKD(0, 0) === "0.0" && formatKD(20, 15) === "1.33");
    check("formatHSPercent takes a fraction", formatHSPercent(0.456) === "46%" && formatHSPercent(0) === "0%");
    check("map names: known, unknown passes through", mapDisplayName("de_dust2") === "Dust II" && mapDisplayName("de_thera") === "de_thera");
    check("weapon names are case-insensitive", weaponDisplayName("AK47") === "AK-47" && weaponDisplayName("m4a1_silencer") === "M4A1-S" && weaponDisplayName("zeus") === "zeus");
  }
}

main().then(() => {
  console.log();
  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
    if (!ok) failed++;
  }
  console.log(`\n${checks.length - failed}/${checks.length} passed`);
  process.exit(failed > 0 ? 1 : 0);
});
