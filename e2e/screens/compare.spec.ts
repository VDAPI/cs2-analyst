/** /compare: the second pick opens the comparison; duels on top, tabs, and the states with nothing to compare. */
import { expect, test } from "../fixtures";

test("wybór drugiego gracza otwiera porównanie", async ({ page, seed }) => {
  await page.goto(`/compare?p1=${seed.playerSteamId}`);
  await page.getByLabel("Szukaj gracza").fill("rywal_1");
  await page.getByRole("button", { name: /rywal_1/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`/compare/${seed.playerSteamId}/vs/\\d+`));
  await expect(page.getByRole("link", { name: "e2e_player", exact: true })).toBeVisible();
  await expect(page.getByText("Pojedynki między sobą")).toBeVisible();

  // A fact marks its rounds; a round leads to the replay.
  const fact = page.getByRole("button", { name: /Przeżyte rundy/ });
  await fact.click();
  await expect(fact).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("link", { name: /^Runda 1\./ }).first()).toHaveAttribute("href", /\/replay\/.+round=1/);
  await expect(page.getByText("środek pozostałych").first()).toBeVisible();

  // Every section stays reachable, one at a time.
  await page.getByRole("link", { name: "Mapy", exact: true }).click();
  await expect(page).toHaveURL(/tab=maps/);
  await expect(page.getByRole("rowheader", { name: "Mirage" })).toBeVisible();
  // One match is no trend: form and the average shape need three of each player.
  await expect(page.getByRole("link", { name: "Forma", exact: true })).toHaveCount(0);

  await page.goto(`/compare?p1=${seed.playerSteamId}`);
  await page.getByLabel("Szukaj gracza").fill("kolega_b");
  await page.getByRole("button", { name: /kolega_b/ }).first().click();
  await page.getByRole("link", { name: "Forma", exact: true }).click();
  await expect(page.getByText(/^Rating, ostatni/)).toBeVisible();
  await page.getByRole("link", { name: "Radar", exact: true }).click();
  await expect(page.getByText("Entry / mecz").first()).toBeVisible();
});

test("ten sam gracz i nieznany gracz prowadzą do wyboru", async ({ page, seed }) => {
  const pick = page.getByRole("link", { name: "Wybierz gracza" });
  await page.goto(`/compare/${seed.playerSteamId}/vs/${seed.playerSteamId}`);
  await expect(page.getByText("To ten sam gracz")).toBeVisible();
  await expect(pick).toHaveAttribute("href", `/compare?p1=${seed.playerSteamId}`);
  await page.goto(`/compare/${seed.playerSteamId}/vs/1`);
  await expect(page.getByText("Brak danych o graczu")).toBeVisible();
});
