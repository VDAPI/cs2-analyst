/** The admin overview: three numbers, subscriptions and server settings; statistics on the analyses tab. */
import { expect, expectNoHorizontalScroll, expectScreen, test } from "../fixtures";

test("przegląd admina: trzy liczby, subskrypcje i ustawienia bez wartości kluczy", async ({ page }) => {
  await page.goto("/admin");
  await expectScreen(page, "Panel admina");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: /^spraw/ })).toBeVisible();
  await expect(main.getByRole("heading", { name: /^płac/ })).toBeVisible();
  await expect(main.getByText(/^\d\/9$/)).toBeVisible();
  await expect(main.getByRole("heading", { name: "Subskrypcje" })).toBeVisible();
  await expect(main.getByRole("heading", { name: "Ruch" })).toBeVisible();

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
