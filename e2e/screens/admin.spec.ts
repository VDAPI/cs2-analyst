/** The admin overview: three numbers, subscriptions and server settings; statistics on the analyses tab. */
import { expect, expectNoHorizontalScroll, expectScreen, test } from "../fixtures";

test("przegląd admina: trzy liczby, subskrypcje i ustawienia bez wartości kluczy", async ({ page }) => {
  await page.goto("/admin");
  await expectScreen(page, "Panel admina");
  const main = page.getByRole("main");
  // Header: how many things to do and how many subscriptions.
  await expect(main.getByText(/^spraw(a|y)?$/)).toBeVisible();
  await expect(main.getByText(/\d+ (subskrypcj|płac)/).first()).toBeVisible();
  for (const name of ["Do zrobienia", "Ruch", "Subskrypcje", "Ustawienia serwera"]) {
    await expect(main.getByRole("region", { name })).toBeVisible();
  }

  // A shut panel keeps its result: how many optional settings are on.
  const config = main.getByRole("region", { name: "Ustawienia serwera" });
  await config.getByRole("button", { name: "Ustawienia serwera" }).click();
  await expect(config.getByText(/\d\/10/).first()).toBeVisible();
  await config.getByRole("button", { name: "Ustawienia serwera" }).click();

  // Names of the missing variables open on request; the database address never shows.
  await main.getByText("Jak włączyć").click();
  await expect(main.getByText("SENTRY_DSN", { exact: true })).toBeVisible();
  await expect(main).not.toContainText("postgresql://");
  await expectNoHorizontalScroll(page);
});

test("statystyki 30 dni rozwijają się na liście analiz", async ({ page }) => {
  await page.goto("/admin/analyses");
  const stats = page.getByTestId("analyses-stats");
  await expect(stats.getByText("Analizy dziennie")).toHaveCount(0);
  await stats.locator("summary").click();
  await expect(stats.getByText("Analizy dziennie")).toBeVisible();
  await expect(stats.getByText("p95 7 dni")).toBeVisible();
  await expect(stats.getByText("Pobieranie z FACEIT")).toBeVisible();
  await expectNoHorizontalScroll(page);
});
