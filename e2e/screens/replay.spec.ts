/** 2D replay from the DB (the .dem is gone after analysis) and the other tool canvases. */
import type { Page } from "@playwright/test";
import { expect, expectCanvasPainted, expectReplayRound, test } from "../fixtures";

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 1024;

/** Seconds into the round, as the timeline tells a screen reader. */
const position = async (page: Page) => Number(await page.getByRole("slider", { name: "Pozycja w rundzie" }).getAttribute("aria-valuenow"));

async function pickRound(page: Page, round: number) {
  if (isPhone(page)) await page.getByRole("button", { name: /^Runda \d+/ }).click();
  await page.getByRole("button", { name: new RegExp(`^Runda ${round},`) }).click();
}

test("replay odtwarza rundę i przełącza rundy", async ({ page, seed }) => {
  const matchId = seed.matchIds[0];
  await page.goto(`/replay/${matchId}`);
  await expectCanvasPainted(page);

  // The round opens at the end of freeze time, on the game's clock.
  await expect(page.getByRole("timer")).toContainText("1:55");
  expect(await position(page)).toBe(0);

  await page.getByRole("button", { name: "Odtwórz" }).click();
  await expect.poll(() => position(page)).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Pauza" }).click();

  // Seeking moves the playhead.
  const before = await position(page);
  await page.getByRole("button", { name: "Do przodu 5 s" }).click();
  await expect.poll(() => position(page)).toBeGreaterThan(before + 3);

  // Round 5 comes from the DB like round 1.
  const ticks = page.waitForResponse(
    (r) => r.url().includes(`/api/matches/${matchId}/ticks`) && r.url().includes("round=5") && r.ok()
  );
  await pickRound(page, 5);
  const body = (await (await ticks).json()) as { source: string; ticks: unknown[] };
  expect(body.source).toBe("db");
  expect(body.ticks.length).toBeGreaterThan(100);
  await expectReplayRound(page, 5);
  await expect.poll(() => position(page)).toBe(0);
  await expectCanvasPainted(page);

  if (isPhone(page)) await page.getByRole("button", { name: "Następna runda" }).click();
  else await page.keyboard.press("Shift+ArrowRight");
  await expectReplayRound(page, 6);
});

test("replay mieści się w oknie, a panele się zwijają", async ({ page, seed }) => {
  await page.goto(`/replay/${seed.matchIds[0]}`);
  await expect(page.getByRole("button", { name: "Odtwórz" })).toBeInViewport({ ratio: 1 });
  const canvas = page.locator("canvas").first();
  const size = async () => {
    const box = await canvas.boundingBox();
    return (box?.width ?? 0) * (box?.height ?? 0);
  };
  const before = await size();
  await page.getByRole("button", { name: isPhone(page) ? "Zwiń listy" : "Zwiń panel", exact: true }).first().click();
  await expect.poll(size).toBeGreaterThan(before);

  // Remembered in the browser.
  await page.reload();
  await expect(page.getByRole("button", { name: isPhone(page) ? "Rozwiń listy" : "Rozwiń panel", exact: true }).first()).toBeVisible();
});

for (const tool of ["heatmaps", "grenades"] as const) {
  test(`kanwa: ${tool}`, async ({ page, seed }) => {
    await page.goto(`/${tool}/${seed.matchIds[0]}`);
    await expectCanvasPainted(page);
  });
}

test("ekonomia meczu: runda z wykresu pokazuje zakupy", async ({ page, seed }) => {
  await page.goto(`/economy/${seed.matchIds[0]}`);
  const round = page.getByRole("button", { name: /^Runda 3,/ });
  await round.click();
  await expect(round).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Runda 3" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Otwórz replay 2D: R3" })).toHaveAttribute("href", /round=3/);

  // The other team's tab keeps the round.
  const tabs = page.getByRole("navigation", { name: "Czyja drużyna" }).getByRole("link");
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Runda 3" })).toBeVisible();
});
