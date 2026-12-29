/** Team (S17): a new tactic board is saved with its steps, and a rival is scouted from a team match. */
import { expect, expectScreen, test } from "../fixtures";

test("tablica taktyczna zapisuje kroki", async ({ page, seed }, testInfo) => {
  const name = `Execute A ${testInfo.project.name}`;
  await page.goto(`/team/${seed.teamId}/boards`);
  await page.getByRole("button", { name: "Nowa taktyka" }).first().click();
  await page.getByRole("tab", { name: "Pusta mapa" }).click();
  await page.getByRole("textbox", { name: "Nazwa" }).fill(name);
  await page.getByRole("button", { name: "Mirage T", exact: true }).click();
  await page.waitForURL(/\/boards\/[\w-]+$/);
  await expectScreen(page, name);

  // A grenade on the map and a second step; the board saves itself.
  await page.getByRole("button", { name: "Granat", exact: true }).click();
  const canvas = page.locator("canvas").first();
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * 0.5, y: box.height * 0.5 } });
  const saved = page.waitForResponse((r) => /\/api\/teams\/[\w-]+\/boards\/[\w-]+$/.test(r.url()) && r.request().method() === "PATCH" && (r.request().postData() ?? "").includes("Drugi krok"));
  await page.getByRole("button", { name: "Nowy krok" }).click();
  await page.getByLabel("Nazwa kroku").fill("Drugi krok");
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await expect(page.getByRole("tab", { name: /Drugi krok/ })).toBeVisible();
});

test("scouting rywala z meczu drużyny", async ({ page, seed }) => {
  // The seeded free team already has its one rival: no way to add another, the list opens the one it has.
  await page.goto(`/team/${seed.teamId}/rivals`);
  await expect(page.getByRole("link", { name: /Rywale E2E/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Z meczu albo po SteamID" })).toBeHidden();
  const refused = await page.request.post(`/api/teams/${seed.teamId}/rivals`, {
    data: { name: "Drugi rywal", steamIds: ["76561198000000099"] },
  });
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toMatchObject({ max: 1, upgrade: true });

  // A new team with the same players still has room for one.
  const created = await page.request.post("/api/teams", { data: { name: "Scouting E2E" } });
  expect(created.ok()).toBe(true);
  const { id } = (await created.json()) as { id: string };
  expect((await page.request.patch(`/api/teams/${id}`, { data: { extraSteamIds: seed.rosterSteamIds } })).ok()).toBe(true);
  await page.goto(`/team/${id}/rivals`);
  await page.getByRole("button", { name: "Z meczu albo po SteamID" }).click();
  await page.getByRole("button", { name: "Scoutuj tę drużynę" }).first().click();
  await page.waitForURL(/\/rivals\/[\w-]+$/);
  await expectScreen(page);
  await expect(page.getByRole("region", { name: "Pistolety" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Plan meczu" })).toBeVisible();
  expect((await page.request.delete(`/api/teams/${id}`)).ok()).toBe(true);
});
