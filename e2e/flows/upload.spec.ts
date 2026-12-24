/**
 * The main path: upload a demo, the worker analyses it, the report and the
 * replay are there, the .dem is deleted, and the analysis can be removed.
 * The demo is a fixture (src/lib/parsers/fixture-demo.ts); everything after
 * the parser is the real pipeline.
 */
import { fixtureDemoText } from "../../src/lib/parsers/fixture-demo";
import { expect, expectCanvasPainted, test } from "../fixtures";
import type { Page } from "@playwright/test";

const ANALYSIS_TIMEOUT = 120_000;

async function uploadDemo(page: Page, name: string, contents: string, opts: { keepDemo?: boolean } = {}) {
  await page.goto("/upload?tab=file");
  await page.locator('input[type="file"][multiple]').setInputFiles({
    name,
    mimeType: "application/octet-stream",
    buffer: Buffer.from(contents),
  });
  await expect(page.getByText(name)).toBeVisible();
  if (opts.keepDemo) await page.getByLabel(/Zachowaj pliki demo/).check();
  await page.getByRole("button", { name: "Wgraj i analizuj" }).click();
}

/** One finished match on /matches. */
const matchRow = (page: Page, matchId: string) =>
  page.getByTestId("match-row").filter({ has: page.locator(`a[href="/report/${matchId}"]`) });

/** Pick something from the row's ⋮ menu. */
async function rowMenu(page: Page, matchId: string, item: string) {
  await openRowMenu(page, matchId);
  await page.getByRole("menuitem", { name: item }).click();
}

const openRowMenu = (page: Page, matchId: string) =>
  matchRow(page, matchId).getByRole("button", { name: /^Więcej/ }).click();

test("upload → analiza → raport → replay → usunięcie analizy", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const name = `e2e-upload-${testInfo.project.name}.dem`;
  await uploadDemo(page, name, fixtureDemoText(11 + testInfo.workerIndex, undefined));

  // One plain upload opens its match when the analysis is done.
  await page.waitForURL(/\/matches\/[a-z0-9]+$/, { timeout: ANALYSIS_TIMEOUT });
  const matchId = page.url().split("/").pop()!;
  await expect(page.getByText("Mirage").first()).toBeVisible();
  await expect(page.getByText("e2e_player").first()).toBeVisible();

  // The old queue address leads to the one list, where it is a finished match now.
  await page.goto("/queue");
  await expect(page).toHaveURL(/\/matches$/);
  await expect(matchRow(page, matchId)).toBeVisible();
  await expect(page.getByTestId("pending-row").filter({ hasText: name })).toHaveCount(0);

  // Report and replay come from the DB …
  await page.goto(`/report/${matchId}`);
  // (a generated match may hold no costly situation: the title says so, the numbers are always there)
  await expect(page.getByRole("heading", { level: 2, name: /kosztown/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Liczby", exact: true })).toBeVisible();
  await page.goto(`/replay/${matchId}`);
  await expectCanvasPainted(page);

  // … and the .dem is gone (deleted after analysis, S7).
  await page.goto("/library");
  await expect(page).toHaveURL(/\/matches$/);
  await openRowMenu(page, matchId);
  await expect(page.getByRole("menuitem", { name: "Demo usunięte" })).toBeVisible();

  // Removing the analysis takes the match with it.
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("menuitem", { name: "Usuń analizę" }).click();
  await expect(matchRow(page, matchId)).toHaveCount(0);
  const res = await page.goto(`/matches/${matchId}`);
  expect(res?.status()).toBe(404);
});

test("„zachowaj demo”, potem ręczne usunięcie pliku", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  const name = `e2e-keep-${testInfo.project.name}.dem`;
  await uploadDemo(page, name, fixtureDemoText(21 + testInfo.workerIndex), { keepDemo: true });
  await page.waitForURL(/\/matches\/[a-z0-9]+$/, { timeout: ANALYSIS_TIMEOUT });
  const matchId = page.url().split("/").pop()!;

  await page.goto("/matches");
  const keptIcon = matchRow(page, matchId).getByRole("img", { name: "Demo zachowane" }).filter({ visible: true });
  await expect(keptIcon).toBeVisible();
  await openRowMenu(page, matchId);
  await expect(page.getByRole("menuitemcheckbox", { name: /Zachowaj demo/ })).toBeChecked();
  await page.keyboard.press("Escape");

  page.once("dialog", (d) => void d.accept());
  await rowMenu(page, matchId, "Usuń demo");
  await expect(keptIcon).toHaveCount(0);
  // The analysis stays.
  await expect(matchRow(page, matchId)).toBeVisible();

  // Clean up so the other specs see only the seed.
  page.once("dialog", (d) => void d.accept());
  await rowMenu(page, matchId, "Usuń analizę");
  await expect(matchRow(page, matchId)).toHaveCount(0);
});

test("uszkodzone demo kończy się błędem w kolejce", async ({ page }, testInfo) => {
  const name = `e2e-zepsute-${testInfo.project.name}.dem`;
  // CS2 magic, so it passes the upload's header check and fails in the parser.
  await uploadDemo(page, name, "PBDEMS2\0 to nie jest demo CS2");
  await expect(page.getByText("Plik uszkodzony albo niepełny.")).toBeVisible({ timeout: ANALYSIS_TIMEOUT });

  await page.goto("/matches");
  const item = page.getByTestId("pending-row").filter({ hasText: name });
  await expect(item.getByRole("link", { name: "Wgraj" })).toBeVisible();
  await expect(item.getByText(/Plik uszkodzony/).filter({ visible: true })).toBeVisible();
  // One tap never loses a demo: it can be taken back for a few seconds.
  await item.getByRole("button", { name: /^Usuń z listy/ }).click();
  await page.getByRole("button", { name: "Cofnij" }).click();
  await expect(item).toBeVisible();
  const deleted = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().includes("/api/uploads/"));
  await item.getByRole("button", { name: /^Usuń z listy/ }).click();
  expect((await deleted).ok()).toBe(true);
  await expect(page.getByText(name)).toHaveCount(0);
});

test("plik, który nie jest demem CS2, jest odrzucony przy wysyłaniu", async ({ page }, testInfo) => {
  const name = `e2e-nie-demo-${testInfo.project.name}.dem`;
  await uploadDemo(page, name, "PK\u0003\u0004 archiwum zip z inną nazwą");
  await expect(page.getByText("To nie jest demo z CS2.")).toBeVisible();
});
