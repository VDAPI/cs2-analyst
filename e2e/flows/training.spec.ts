/**
 * Training → "Dziś" (S22, R01): pick a day of the week, see how a step is
 * done, download the day's .cfg, tick the day off and back on, look at a
 * teammate's training and come back.
 */
import type { Locator } from "@playwright/test";
import { expect, expectNoHorizontalScroll, test } from "../fixtures";

/** SteamID of the first player in the picker who isn't `own`. */
const otherPlayer = (picker: Locator, own: string) =>
  picker.locator("option").evaluateAll((all, me) => (all as HTMLOptionElement[]).find((o) => o.value !== me)!.value, own);

test("trening: dzień, krok, .cfg i odhaczenie dnia", async ({ page }) => {
  await page.goto("/training");
  const week = page.getByRole("navigation", { name: "Tydzień" });
  await expect(week.getByRole("link")).toHaveCount(7);
  await expect(week.locator("[aria-current=true]")).toContainText("Dziś");
  await expect(page.getByRole("button", { name: /^Dziś · .+ · \d+ min$/ })).toBeVisible();

  // Another day changes the address and the steps in the browser, without asking the server again.
  const asked: string[] = [];
  page.on("request", (r) => r.url().includes("/training") && asked.push(r.url()));
  const sunday = week.getByRole("link", { name: /^Niedziela/ });
  await sunday.click();
  await expect(sunday).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(/[?&]day=6/);
  const steps = page.locator("ol > li");
  await expect(steps.first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Otwórz Postęp: Przegląd tygodnia" })).toHaveAttribute("href", /\/training\?tab=postep/);
  expect(asked).toEqual([]);

  // The row opens "how"; the way out is a button of its own.
  await expect(steps.first()).toContainText("Rozgrzewka");
  await expect(steps.first().getByRole("link", { name: /^Otwórz Workshop: / })).toHaveAttribute("href", /steamcommunity\.com\/workshop/);
  const row = steps.first().locator("button[aria-expanded]");
  await row.click();
  await expect(row).toHaveAttribute("aria-expanded", "true");
  await expectNoHorizontalScroll(page);

  // No grenades on Sunday: the .cfg waits inside the first step.
  const [download] = await Promise.all([page.waitForEvent("download"), steps.first().getByRole("link", { name: ".cfg" }).click()]);
  expect(download.suggestedFilename()).toBe("cs2a_routine.cfg");

  // The desktop and phone runs share the account and only Monday is never in the future, so just one of them ticks it.
  if (test.info().project.name.startsWith("mobile")) return;
  const monday = week.getByRole("link", { name: /^Poniedziałek/ });
  await monday.click();
  await expect(monday).toHaveAttribute("aria-current", "true");
  await page.getByRole("button", { name: "Dzień zrobiony" }).click();
  await expect(monday).toHaveAccessibleName(/zrobione$/);
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(monday).not.toHaveAccessibleName(/zrobione$/);
  // Enabled again = saved, so the next run starts from an unticked day.
  await expect(page.getByRole("button", { name: "Dzień zrobiony" })).toBeEnabled();
});

test("trening: inny gracz zachowuje dzień i ma drogę powrotną", async ({ page }) => {
  await page.goto("/training");
  const week = page.getByRole("navigation", { name: "Tydzień" });
  await week.getByRole("link", { name: /^Poniedziałek/ }).click();
  const picker = page.getByLabel("Czyj trening");
  const own = await picker.inputValue();
  const mate = await otherPlayer(picker, own);
  await picker.selectOption(mate);
  await expect(page).toHaveURL(new RegExp(`player=${mate}`));
  await expect(page.getByRole("heading", { level: 1, name: /^Trening ?: / })).toBeVisible();
  await expect(week.locator("[aria-current=true]")).toHaveAccessibleName(/^Poniedziałek/);
  // Nothing to tick off: the days done belong to the viewer's own plan.
  await expect(page.getByRole("button", { name: "Dzień zrobiony" })).toHaveCount(0);
  await page.getByRole("link", { name: "Wróć do siebie" }).click();
  await expect(picker).toHaveValue(own);
  await expect(page.getByRole("heading", { level: 1, name: "Trening", exact: true })).toBeVisible();
});
