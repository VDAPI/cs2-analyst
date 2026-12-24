/**
 * A pasted lobby becomes a plan. FACEIT is not reachable from the suite, so the
 * two scouting endpoints answer with a room of ten made-up players.
 */
import { expect, expectNoHorizontalScroll, test } from "../fixtures";
import { buildTeam, type Faction, type PlayStyle, type ScoutPlayer, type ScoutReport } from "../../src/lib/scouting/analysis";

const ROOM = "1-0b2c3d4e-5f60-4718-9a2b-3c4d5e6f7a8b";
const MAPS = ["de_mirage", "de_nuke", "de_inferno"];

function player(nickname: string, kd: number, style: Partial<PlayStyle> = {}): ScoutPlayer {
  const all: PlayStyle = { entry: null, entryRate: null, sniper: null, ...style };
  return {
    playerId: nickname,
    steamId: null,
    nickname,
    avatar: null,
    country: null,
    level: 10,
    elo: 2100,
    failed: false,
    hasStats: true,
    lifetime: { matches: 1200, winRate: 50, kd },
    style: all,
    recent: { matches: 20, wins: 10, kd, maps: {}, games: [] },
    maps: MAPS.map((map) => ({ map, matches: 300, wins: 150, kd, style: all })),
  };
}

const team = (faction: Faction, names: string[]) =>
  buildTeam(
    faction,
    `team_${names[0]}`,
    null,
    names.map((name, i) => {
      if (i === 0) return player(name, 1.35, { entry: { n: 900, won: 540 }, entryRate: 0.28 });
      if (i === 1) return player(name, 1.05, { sniper: 0.4 });
      return player(name, i === 4 ? 0.75 : 1);
    }),
    MAPS
  );

const report: ScoutReport = {
  matchId: ROOM,
  status: "READY",
  faceitUrl: `https://www.faceit.com/pl/cs2/room/${ROOM}`,
  mapPool: MAPS,
  pickedMap: "de_mirage",
  teams: [team("faction1", ["Ala", "Bob", "Cel", "Dan", "Ewa"]), team("faction2", ["rival1", "rival2", "rival3", "rival4", "rival5"])],
  myFaction: "faction1",
  fetchedAt: "2026-12-23T12:00:00.000Z",
  demos: [],
  rivalTeams: [],
  savedRivals: [],
};

test("wklejone lobby daje plan na przypisaną mapę", async ({ page }) => {
  await page.route("**/api/scouting", (route) => route.fulfill({ json: report }));
  await page.route("**/api/scouting/ground?**", (route) => route.fulfill({ json: { ground: null } }));
  await page.goto("/scouting");
  const link = page.getByRole("textbox", { name: "Link do pokoju FACEIT" });
  await link.fill(report.faceitUrl!);
  await page.getByRole("button", { name: "Sprawdź lobby" }).click();

  await expect(page.getByText("Pierwszy pojedynek dla Ala")).toBeVisible();
  await expect(page.getByText("Nie walczcie solo z rival1")).toBeVisible();
  await expect(page.getByText("Ich AWP to rival2", { exact: false })).toBeVisible();
  await expect(page.getByText("Szukajcie walk z najsłabszym: rival5", { exact: false })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`room=${ROOM}`));
  await expectNoHorizontalScroll(page);

  // The link field makes room for the result and comes back for another lobby.
  await expect(link).toBeHidden();
  await page.getByRole("button", { name: "Inne lobby" }).click();
  await expect(link).toBeVisible();
  await expect(link).toHaveValue("");
});

test("veto: ban, plan mapy z listy i pozycje rywali", async ({ page }) => {
  const [us, them] = report.teams;
  const weak = us.maps.map((m) => (m.map === "de_nuke" ? { ...m, wins: 600, winRate: 0.4 } : m));
  const veto: ScoutReport = {
    ...report,
    status: "VOTING",
    pickedMap: null,
    teams: [{ ...us, maps: weak }, { ...them, players: them.players.map((p, i) => ({ ...p, steamId: `7656119800000000${i}` })) }],
    demos: [{ steamId: "76561198000000001", map: "de_mirage", matches: 2, matchId: "m", round: 1, ctSpot: { place: "Ticket", rounds: 9, of: 12, at: [-700, -2100, -170] } }],
  };
  await page.route("**/api/scouting", (route) => route.fulfill({ json: veto }));
  await page.goto(`/scouting?room=${ROOM}`);
  await expect(page.getByText("Banuj: Nuke").first()).toBeVisible();
  await page.getByRole("button", { name: /Mirage/ }).first().click();
  await expect(page.getByText("Flash na Ticket", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /Flash na Ticket/ }).click();
  await expect(page.getByText("Najczęstsze pozycje rywali na CT", { exact: false })).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("spóźniona odpowiedź nie cofa na scouting", async ({ page }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/scouting", async (route) => {
    await held;
    await route.fulfill({ json: report }).catch(() => undefined);
  });
  await page.goto(`/scouting?room=${ROOM}`);
  await expect(page.getByText("Sprawdzam graczy…")).toBeVisible();
  await page.locator('a[href="/matches"]:visible').first().click();
  await expect(page).toHaveURL(/\/matches/);
  const answered = page.waitForResponse("**/api/scouting");
  answer();
  await answered;
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/matches/);
});
