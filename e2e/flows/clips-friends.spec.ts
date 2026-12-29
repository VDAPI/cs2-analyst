/** S25: a play from /clips downloads as a GIF and opens through a public link; an invite link adds a friend to the ranking. */
import type { Browser } from "@playwright/test";
import { expect, test } from "../fixtures";
import { registerPlayer, visitor } from "../register";

test("akcje: odtwarzacz, pobranie GIF i publiczny link do klipu", async ({ page, browser, isMobile, seed }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  // The old mistakes tab leads to the screen, without an error.
  // One seeded match: the upload flows run in parallel and delete the latest one.
  await page.goto(`/clips?tab=mistakes&match=${seed.matchIds[0]}`);
  await expect(page).toHaveURL(new RegExp(`/clips\\?match=${seed.matchIds[0]}$`));
  await expect(page.getByRole("heading", { name: "Akcje", level: 1 })).toBeVisible();

  // The best play of the match is loaded and plays by itself (or waits, with reduced motion).
  await expect(page.getByRole("button", { name: /^(Pauza|Odtwórz)$/ })).toBeEnabled({ timeout: 30_000 });
  // Another play from the list takes the player over.
  const rows = page.locator("ul button[aria-pressed]");
  await expect(rows.first()).toHaveAttribute("aria-pressed", "true");
  if ((await rows.count()) > 1) {
    await rows.nth(1).click();
    await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /^(Pauza|Odtwórz)$/ })).toBeEnabled({ timeout: 30_000 });
  }

  await page.getByRole("button", { name: isMobile ? "Pobierz" : "Inny format", exact: true }).click();
  const download = page.waitForEvent("download", { timeout: 90_000 });
  await page.getByRole("menuitem", { name: isMobile ? "Zapisz GIF" : "Pobierz GIF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^cs2-analyst-[a-z0-9-]+\.gif$/);
  const stream = await file.createReadStream();
  const head: Buffer = await new Promise((resolve, reject) => {
    stream.once("readable", () => resolve(stream.read(6) as Buffer));
    stream.once("error", reject);
  });
  expect(head.toString("latin1")).toBe("GIF89a");

  const share = async () => {
    const created = page.waitForResponse((r) => r.url().endsWith("/api/shares") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Kopiuj link do klipu" }).click();
    const res = await created;
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { path: string }).path;
  };
  const path = await share();
  // The same clip again: the same link.
  expect(await share()).toBe(path);

  const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const guest = await visitor.newPage();
  await guest.goto(path);
  await expect(guest.getByText("Udostępniony klip")).toBeVisible();
  await expect(guest.getByRole("slider", { name: "Przewijanie klipu" })).toBeVisible();
  await expect(guest.getByRole("button", { name: /^(Pauza|Odtwórz)$/ })).toBeEnabled({ timeout: 30_000 });
  await expect(guest.getByRole("link", { name: "Replay" })).toHaveCount(0);
  await visitor.close();
});

async function registerFriend(browser: Browser, email: string) {
  const ctx = await browser.newContext(visitor());
  const page = await ctx.newPage();
  await registerPlayer(page, { nick: "Kumpel E2E", email, password: "kumpel-haslo-1" });
  return { ctx, page };
}

test("znajomi: link zaproszenia dodaje znajomego do rankingu", async ({ page, browser }, testInfo) => {
  const res = await page.request.post("/api/friends/code", { data: {} });
  expect(res.ok()).toBe(true);
  const { path } = (await res.json()) as { path: string };
  expect(path).toMatch(/^\/friends\/add\/[\w-]{12}$/);

  const friend = await registerFriend(browser, `kumpel-${testInfo.project.name}-${Date.now()}@example.com`);
  await friend.page.goto(path);
  await expect(friend.page.getByText("E2E Gracz").first()).toBeVisible();
  await friend.page.getByRole("button", { name: "Dodaj do znajomych" }).click();
  await friend.page.waitForURL((url) => url.pathname === "/friends");
  await expect(friend.page.getByText("E2E Gracz").first()).toBeVisible();
  await friend.ctx.close();

  // The inviter sees the friend in the ranking without a place: no account linked, no matches.
  await page.goto("/friends");
  const ranking = page.getByRole("region", { name: "Ranking", exact: true });
  await expect(ranking.getByRole("listitem").filter({ hasText: "Kumpel E2E" }).first()).toContainText("bez Steama/FACEIT");
  await ranking.locator("summary", { hasText: "Znajomi" }).click();
  // One place with the invite link and one button that copies it.
  await expect(page.locator("[data-invite-link]")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Kopiuj link" })).toHaveCount(1);

  // Switching the metric is instant and keeps the address, without a page load.
  await ranking.getByRole("combobox", { name: "Metryka rankingu" }).selectOption("adr");
  await expect(page).toHaveURL(/\/friends\?metric=adr$/);

  // Remove again, so the other project's run starts from the same state.
  page.on("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: /Usuń: Kumpel E2E/ }).first().click();
  await expect(page.getByText("Kumpel E2E")).toHaveCount(0);
});

test("znajomi: nieaktualny link zaproszenia mówi, co zrobić", async ({ page }) => {
  await page.goto("/friends/add/AAAAAAAAAAAA");
  await expect(page.getByText("Ten link już nie działa. Poproś o nowy.")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Znajomi", exact: true }).click();
  await expect(page).toHaveURL(/\/friends$/);
});
