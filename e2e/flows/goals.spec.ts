/** The player's own goal on "Postęp": added, changed and removed; a goal of the week can't be changed. */
import { expect, expectNoHorizontalScroll, test } from "../fixtures";

test("własny cel: dodanie, zmiana i usunięcie", async ({ page }, testInfo) => {
  // Both projects use one account, so each works on its own metric.
  const phone = testInfo.project.name.startsWith("mobile");
  const metric = phone ? "kd" : "adr";
  const [first, second] = phone ? ["3", "4"] : ["150", "160"];
  const setGoal = async (target: string) => {
    const res = await page.request.post("/api/progress/goals", { data: { metric, target: Number(target) } });
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { goal: { id: string } }).goal.id;
  };
  // A run that stopped halfway leaves its goal behind.
  expect((await page.request.delete(`/api/progress/goals/${await setGoal(first)}`)).ok()).toBe(true);

  await page.goto("/training?tab=postep");
  const own = page.getByRole("region", { name: "Twoje cele" });
  const row = own.getByRole("listitem").filter({ has: page.locator(`[aria-controls="track-own-${metric}"]`) });
  await expect(row).toHaveCount(0);

  await own.getByRole("button", { name: "Dodaj cel" }).click();
  await own.getByRole("combobox").selectOption(metric);
  await own.getByRole("textbox").fill(first);
  await own.getByRole("button", { name: "Zapisz" }).click();
  const head = row.locator(`[aria-controls="track-own-${metric}"]`);
  await expect(head).toContainText(`≥ ${first}`);

  if ((await head.getAttribute("aria-expanded")) === "false") await head.click();
  await expectNoHorizontalScroll(page);
  await row.getByRole("button", { name: "Zmień cel" }).click();
  await row.getByRole("textbox").fill(second);
  await row.getByRole("button", { name: "Zapisz" }).click();
  await expect(head).toContainText(`≥ ${second}`);
  // Changing a goal keeps one goal per metric, also after a reload.
  await page.reload();
  await expect(row).toHaveCount(1);
  await expect(head).toContainText(`≥ ${second}`);
  if ((await head.getAttribute("aria-expanded")) === "false") await head.click();

  await row.getByRole("button", { name: "Usuń" }).click();
  await expect(row).toHaveCount(0);
  await page.reload();
  await expect(own).toBeVisible();
  await expect(row).toHaveCount(0);

  // A goal of the week comes from the plan: it can only be followed by a goal of the player's own.
  await expect(page.getByRole("region", { name: "Cele tygodnia" }).getByRole("button", { name: "Zmień cel" })).toHaveCount(0);
});
