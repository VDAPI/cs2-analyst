/** S24: a pro picked as favourite stays one press away on the next visit. */
import { expect, test } from "../fixtures";

test("ulubiony zawodowiec zostaje zapamiętany", async ({ page }, testInfo) => {
  // One favourite per account: the desktop and mobile runs share it, so only one of them changes it.
  test.skip(testInfo.project.name !== "desktop-flows", "the favourite is per account");
  await page.goto("/play-like-pro");
  await page.getByRole("button", { name: "Wybierz zawodnika" }).click();
  const last = page.locator("[data-player]").last();
  const steamId = await last.getAttribute("data-player");
  const row = page.locator("li", { has: page.locator(`[data-player="${steamId}"]`) });

  const saved = page.waitForResponse((r) => r.url().endsWith("/api/user/favorite-pro") && r.ok());
  await row.getByRole("button", { name: /^Ustaw jako ulubionego/ }).click();
  await saved;
  await expect(row.getByRole("button", { name: /^Ulubiony/ })).toHaveAttribute("aria-pressed", "true");
  const name = (await row.locator("[data-player] span").first().textContent())!;

  await page.goto("/play-like-pro");
  await page.getByRole("group", { name: "Porównanie" }).getByRole("button", { name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`vs=player&pro=${steamId}`));
});
