/**
 * Every screen on main renders for a logged-in player, at 1280 px and at
 * 360 px: no error page, no browser errors, its title, no sideways page
 * scroll, and a screenshot compared with the committed baseline.
 */
import type { Locator, Page } from "@playwright/test";
import type { SeedState } from "../env";
import { expect, expectCanvasPainted, expectNoHorizontalScroll, expectScreen, settle, test } from "../fixtures";

interface Screen {
  name: string;
  path: (s: SeedState) => string;
  heading?: RegExp;
  /** Parts that depend on today's date (monthly limits, last refresh), masked in the screenshot. */
  volatile?: (page: Page) => Locator[];
  /** Keeps a live connection open, so the network is never quiet: ready once the map is drawn. */
  live?: boolean;
  /** No screenshot: the screen is mostly "today" numbers (still checked for errors and layout). */
  noScreenshot?: boolean;
}

const monthlyLimit = (page: Page) => [page.getByText(/W tym miesiącu/i).locator("..")];
// The clip plays by itself.
const clipTrack = (page: Page) => [page.getByRole("slider")];
const lastRefresh = (page: Page) => [page.getByText(/Ostatnie przeliczenie/)];

const SCREENS: Screen[] = [
  { name: "mecze", path: () => "/matches", volatile: (page) => [page.getByTestId("plan-usage")] },
  { name: "mecz", path: (s) => `/matches/${s.matchIds[0]}` },
  { name: "raporty", path: () => "/report" },
  { name: "raport", path: (s) => `/report/${s.matchIds[0]}` },
  { name: "postep", path: () => "/training?tab=postep" },
  // The weekly plan is built for the current week: checked, not screenshotted. The old address leads to its tab.
  { name: "trener", path: () => "/coach", noScreenshot: true },
  { name: "porady", path: () => "/training?tab=porady", noScreenshot: true },
  // Today's day of that plan: same reason.
  { name: "trening", path: () => "/training", noScreenshot: true },
  { name: "upload", path: () => "/upload?tab=file", volatile: (page) => [page.getByText(/Zostało \d+/)] },
  { name: "premier", path: () => "/upload?tab=premier", volatile: (page) => [page.getByText(/zostało \d+/)] },
  { name: "gracze", path: () => "/players" },
  { name: "gracz", path: (s) => `/players/${s.playerSteamId}` },
  { name: "porownanie", path: () => "/compare" },
  { name: "porownanie-graczy", path: (s) => `/compare/${s.playerSteamId}/vs/${s.opponentSteamId}` },
  { name: "replay-lista", path: () => "/replay" },
  { name: "replay", path: (s) => `/replay/${s.matchIds[0]}`, live: true },
  { name: "heatmapy", path: () => "/heatmaps" },
  { name: "heatmapa-meczu", path: (s) => `/heatmaps/${s.matchIds[0]}` },
  { name: "heatmapa-mapy", path: () => "/heatmaps/map/de_mirage" },
  { name: "granaty", path: () => "/grenades" },
  { name: "granaty-meczu", path: (s) => `/grenades/${s.matchIds[0]}` },
  { name: "lineupy", path: () => "/lineups" },
  { name: "pozycje", path: () => "/callouts?map=de_mirage" },
  { name: "ekonomia", path: () => "/economy" },
  { name: "ekonomia-meczu", path: (s) => `/economy/${s.matchIds[0]}` },
  { name: "mechanika", path: (s) => `/mechanics/${s.matchIds[0]}` },
  { name: "scouting", path: () => "/scouting" },
  // One screen (R01): the old /pro address opens its folded norms.
  { name: "pro", path: () => "/pro?map=de_mirage&side=T", heading: /Ty vs pro/ },
  { name: "graj-jak-pro", path: () => "/play-like-pro?map=de_mirage&side=T", heading: /Ty vs pro/ },
  { name: "ustawienia", path: () => "/settings" },
  { name: "faceit-pokoj", path: () => "/faceit/room/1-00000000-0000-4000-8000-000000000000" },
  // Clips and friends (S25). The weekly challenges change every Monday: masked, like the random invite link.
  { name: "klipy", path: () => "/clips", volatile: clipTrack },
  { name: "klipy-meczu", path: (s) => `/clips?match=${s.matchIds[0]}`, volatile: clipTrack },
  { name: "znajomi", path: () => "/friends", volatile: (page) => [page.getByRole("region", { name: "Wyzwania tygodnia" }), page.locator("[data-invite-link]")] },
  { name: "platnosci", path: () => "/billing", volatile: monthlyLimit },
  // Team (S17). /team opens the only team's dashboard.
  { name: "druzyna", path: () => "/team", heading: /E2E Drużyna/ },
  { name: "druzyna-mecze", path: (s) => `/team/${s.teamId}/matches` },
  { name: "druzyna-mapa", path: (s) => `/team/${s.teamId}/map` },
  { name: "druzyna-mecz", path: (s) => `/matches/${s.matchIds[0]}/team` },
  { name: "druzyny-lista", path: () => "/team?all=1" },
  { name: "druzyna-rywale", path: (s) => `/team/${s.teamId}/rivals` },
  { name: "druzyna-rywal", path: (s) => `/team/${s.teamId}/rivals/${s.rivalId}` },
  { name: "druzyna-rywal-mapa", path: (s) => `/team/${s.teamId}/rivals/${s.rivalId}/map?view=plays` },
  { name: "druzyna-tablice", path: (s) => `/team/${s.teamId}/boards` },
  { name: "druzyna-tablica", path: (s) => `/team/${s.teamId}/boards/${s.boardId}` },
  { name: "druzyna-ustawienia", path: (s) => `/team/${s.teamId}/settings` },
  { name: "admin", path: () => "/admin", noScreenshot: true },
  // The folded 30-day line counts from today.
  { name: "admin-analizy", path: () => "/admin/analyses", volatile: (page) => [page.getByTestId("analyses-stats")] },
  { name: "admin-uzytkownicy", path: () => "/admin/users", noScreenshot: true },
  { name: "admin-pro", path: () => "/admin/pro", volatile: lastRefresh },
];

for (const screen of SCREENS) {
  test(`ekran: ${screen.name}`, async ({ page, seed }) => {
    await page.goto(screen.path(seed));
    await expectScreen(page, screen.heading);
    if (screen.live) {
      await expectCanvasPainted(page);
      await page.evaluate(() => document.fonts.ready);
    } else await settle(page);
    await expectNoHorizontalScroll(page);
    if (screen.noScreenshot) return;
    await expect(page).toHaveScreenshot(`${screen.name}.png`, {
      // Canvases (replay, heatmaps) are checked by their own specs.
      mask: [page.locator("canvas"), ...(screen.volatile?.(page) ?? [])],
    });
  });
}
