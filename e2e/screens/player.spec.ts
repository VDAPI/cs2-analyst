/** Player profile: the cause board opens the report windows, the other sections live in tabs. */
import { expect, test } from "../fixtures";

test("profil gracza: przyczyna, klipy i zakładki", async ({ page, seed }) => {
  await page.goto(`/players/${seed.playerSteamId}`);
  await page.getByRole("button", { name: /^Obejrzyj/ }).click();
  await expect(page.getByRole("link", { name: "W raporcie" })).toHaveAttribute("href", /\/report\//);

  const tabs = page.getByRole("navigation", { name: "Sekcje profilu" });
  await tabs.getByRole("link", { name: "Ekonomia" }).click();
  await expect(page).toHaveURL(/tab=ekonomia/);
  await expect(page.getByRole("columnheader", { name: "Zakup" })).toBeVisible();
});
