/** The match screen: result, round axis with its panel, one table for both teams. */
import { expect, expectNoHorizontalScroll, test } from "../fixtures";

test("mecz: wynik, runda z adresu i strzałki", async ({ page, seed }) => {
  await page.goto(`/matches/${seed.matchIds[0]}?r=3`);
  await expect(page.getByTestId("match-score")).toContainText(/Wygrana|Przegrana|Remis/);

  const round = (n: number) => page.getByRole("button", { name: new RegExp(`^Runda ${n},`) });
  const panel = page.getByRole("region", { name: /^Runda \d+$/ });
  await expect(round(3)).toHaveAttribute("aria-pressed", "true");
  await expect(panel).toHaveAccessibleName("Runda 3");

  await round(3).focus();
  await page.keyboard.press("ArrowRight");
  await expect(round(4)).toBeFocused();
  await expect(panel).toHaveAccessibleName("Runda 4");
  await expect(page).toHaveURL(/[?&]r=4/);

  // On a phone a tap on the round scrolls to its panel, so folding is the panel's own button.
  await panel.getByRole("button", { name: "Zwiń rundę" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]r=/);
});

test("mecz: z zabójstwa do replaya w tym momencie", async ({ page, seed }) => {
  await page.goto(`/matches/${seed.matchIds[0]}?r=2`);
  await page.getByRole("list", { name: "Przebieg rundy" }).getByRole("link").first().click();
  await expect(page).toHaveURL(new RegExp(`/replay/${seed.matchIds[0]}\\?round=2&tick=\\d+`));
});

test("mecz: więcej kolumn przewija się w tabeli, nie na stronie", async ({ page, seed }) => {
  await page.goto(`/matches/${seed.matchIds[0]}`);
  await expect(page.getByRole("columnheader", { name: "Przez smoke" })).toHaveCount(0);
  await page.getByRole("button", { name: "Więcej kolumn" }).click();
  await expect(page.getByRole("columnheader", { name: "Przez smoke" })).toBeAttached();
  await expect(page.getByRole("columnheader", { name: "Gracz" })).toBeInViewport();
  await expectNoHorizontalScroll(page);
  await expect(page.getByRole("link", { name: "Profil gracza e2e_player" })).toHaveAttribute("href", `/players/${seed.playerSteamId}`);
  await page.getByRole("link", { name: "e2e_player", exact: true }).last().click();
  await expect(page).toHaveURL(new RegExp(`/report/${seed.matchIds[0]}\\?player=${seed.playerSteamId}`));
});

test("mecz: zabójstwo na liście i na mapie to jedno, zagranie podświetla swoje", async ({ page, seed }) => {
  await page.goto(`/matches/${seed.matchIds[0]}?r=2`);
  const list = page.getByRole("list", { name: "Przebieg rundy" });
  const first = page.getByRole("group", { name: /^Podgląd: zabójstwa/ }).getByRole("link", { name: /^Zabójstwo 1:/ });
  await expect(first).toHaveAttribute("href", (await list.getByRole("link").first().getAttribute("href"))!);
  const play = page.getByRole("region", { name: "Runda 2" }).getByTitle("Pokaż jego zabójstwa").first();
  await play.click();
  await expect(play).toHaveAttribute("aria-pressed", "true");
});
