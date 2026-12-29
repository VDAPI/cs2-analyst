/** The report of a seeded match: costly situations, their clip window, the tabs, the jump into the replay. */
import { expect, expectCanvasPainted, expectNoHorizontalScroll, expectReplayRound, test } from "../fixtures";

/** The account's player has costly situations in the second match and none in the first. */
const COSTLY = 1;
const PREVIEW = "canvas[aria-label='Kadr z klipu 2D']";

test("raport pokazuje przebieg meczu, przyczyny i klip", async ({ page, seed }) => {
  await page.goto(`/report/${seed.matchIds[COSTLY]}`);
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: /^\d+ kosztown/ })).toBeVisible();
  await expect(page.getByTestId("insight-advice").first()).toBeVisible();
  // The big clip is drawn from the stored replay data, without a click.
  await expectCanvasPainted(page, PREVIEW);
  // The whole match in one line; a costly round goes to the big clip, by mouse and by keyboard, and the clip opens its window.
  const line = page.getByRole("group", { name: "Przebieg meczu" });
  await expect(line.getByLabel(/^Runda 1,/)).toBeVisible();
  const costly = line.getByRole("button", { name: /kosztowna sytuacja/ });
  for (const round of [costly.last(), costly.first()]) {
    await round.focus();
    await page.keyboard.press("Enter");
    await expect(round).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  const nr = /\d+/.exec((await costly.first().getAttribute("aria-label")) ?? "")?.[0];
  const stage = page.getByTestId("insight-clip");
  await expect(stage).toHaveAccessibleName(new RegExp(`runda ${nr},`));
  await expectCanvasPainted(page, PREVIEW);
  await stage.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expectNoHorizontalScroll(page);
});

test("okno klipu: klawiatura, adres i przejście do replayu", async ({ page, seed }) => {
  const matchId = seed.matchIds[COSTLY];
  await page.goto(`/report/${matchId}`);
  await expectCanvasPainted(page, PREVIEW);
  await page.getByRole("button", { name: /Obejrzyj/ }).click();
  const clip = page.getByRole("dialog");
  await expect(clip).toBeVisible();
  await expectCanvasPainted(page, "[role=dialog] canvas");
  await expect(page).toHaveURL(/[?&]s=R\d+-\d+/);

  const first = page.url();
  await page.keyboard.press("ArrowRight");
  await expect(page).not.toHaveURL(first);
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(first);

  await page.keyboard.press("Escape");
  await expect(clip).toHaveCount(0);
  await expect(page).not.toHaveURL(/[?&]s=/);
  await expect(page.getByRole("button", { name: /Obejrzyj/ })).toBeFocused();

  // The address alone opens the same clip; from there the replay starts at that round.
  await page.goto(first);
  await clip.getByRole("link", { name: "Replay" }).filter({ visible: true }).click();
  await expect(page).toHaveURL(new RegExp(`/replay/${matchId}\\?.*round=\\d+`));
  const round = new URL(page.url()).searchParams.get("round");
  await expectReplayRound(page, Number(round));
  await expectCanvasPainted(page);
});

test("mecz bez kosztownych błędów: liczby, lista śmierci i klip każdej z nich", async ({ page, seed }) => {
  await page.goto(`/report/${seed.matchIds[0]}`);
  await expect(page.getByRole("heading", { level: 2, name: "Bez kosztownych błędów" })).toBeVisible();
  // Something true to watch even then: the best round or what the deaths have in common.
  await expectCanvasPainted(page, PREVIEW);
  await expect(page.getByRole("heading", { name: "Liczby", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Otwórz klip śmierci: runda \d+/ }).first().click();
  const clip = page.getByRole("dialog");
  await expectCanvasPainted(page, "[role=dialog] canvas");
  await expect(clip.getByText("Odległość do rywala")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(clip).toHaveCount(0);
  await expectNoHorizontalScroll(page);
});

test("wszystkie błędy: rada, ćwiczenie i podgląd 2D przy każdym", async ({ page, seed }) => {
  const matchId = seed.matchIds[0];
  await page.goto(`/report/${matchId}`);
  await page.getByRole("link", { name: /^Wszystkie błędy/ }).click();
  await expect(page).toHaveURL(/[?&]tab=all/);
  // A type with moments ("4×"); some rows are only a number below the threshold.
  const issue = page.locator("details[id^='issue-']").filter({ hasText: /\d+×/ }).first();
  await issue.locator("summary").click();
  await expect(issue.getByText("Rada:").first()).toBeVisible();
  await expect(issue.getByText("Ćwiczenie:").first()).toBeVisible();
  const ticks = page.waitForResponse((r) => r.url().includes(`/api/matches/${matchId}/ticks`) && r.ok());
  await issue.getByRole("button", { name: "Podgląd 2D" }).first().click();
  await ticks;
  await expect(issue.locator("canvas").first()).toBeVisible();
});

test("zakładki raportu mieszczą się na ekranie", async ({ page, seed }) => {
  for (const tab of ["role", "coach", "pro", "good", "all"]) {
    await page.goto(`/report/${seed.matchIds[0]}?tab=${tab}`);
    await expect(page.locator("nav[aria-label='Raport'] [aria-current=page]")).toBeInViewport();
    await expectNoHorizontalScroll(page);
  }
});

test("przewodnik po raporcie otwiera się z przycisku", async ({ page, seed }) => {
  await page.goto(`/report/${seed.matchIds[COSTLY]}`);
  // The seeded account has finished the guide: it doesn't open by itself.
  await expect(page.getByTestId("insight-advice").first()).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Wybierz gracza" })).toHaveCount(0);
  await page.getByRole("button", { name: "Jak czytać", exact: true }).click();
  await page.getByRole("button", { name: "Jak czytać raport" }).click();
  const tour = page.getByTestId("report-tour");
  await expect(tour).toBeVisible();
  await expect(tour.getByRole("heading", { name: "Wybierz gracza" })).toBeVisible();
  await tour.getByRole("button", { name: "Dalej" }).click();
  await expect(tour.getByRole("heading", { name: "Podsumowanie meczu" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toHaveCount(0);
});
