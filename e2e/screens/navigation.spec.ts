/** Getting around: sidebar on desktop, bottom bar and drawer on a phone. */
import { expect, test } from "../fixtures";

test("nawigacja prowadzi do ekranów", async ({ page, isMobile }) => {
  await page.goto("/matches");
  if (isMobile) {
    await page.getByRole("button", { name: /menu/i }).first().click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await drawer.getByRole("link", { name: "Raport", exact: true }).click();
  } else {
    await page.getByRole("navigation").getByRole("link", { name: "Raport", exact: true }).first().click();
  }
  await expect(page).toHaveURL(/\/report$/);
  await expect(page.locator("h1").first()).toBeVisible();
});

test("lista meczów otwiera raport i statystyki meczu", async ({ page, seed, isMobile }) => {
  const id = seed.matchIds[0];
  await page.goto("/matches");
  const row = page.getByTestId("match-row").filter({ has: page.locator(`a[href="/report/${id}"]`) });
  // The whole row is the report link, not just the map name.
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/report/${id}$`));

  await page.goto("/matches");
  await row.getByRole("button", { name: /^Więcej/ }).click();
  if (isMobile) await expect(page.getByRole("menuitem", { name: "Replay 2D" })).toHaveAttribute("href", `/replay/${id}`);
  await page.getByRole("menuitem", { name: "Statystyki meczu" }).click();
  await expect(page).toHaveURL(new RegExp(`/matches/${id}$`));
  await expect(page.getByText("e2e_player").first()).toBeVisible();
});

test("dawna kolejka i biblioteka prowadzą do listy meczów", async ({ page }) => {
  await page.goto("/queue");
  await expect(page).toHaveURL(/\/matches$/);
  await page.goto("/library?map=de_mirage");
  await expect(page).toHaveURL(/\/matches\?map=de_mirage$/);
  await expect(page.getByLabel("Filtr mapy")).toHaveValue("de_mirage");
});
