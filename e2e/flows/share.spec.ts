/** A public report link opens without an account. */
import { expect, test } from "../fixtures";

test("udostępniony raport działa bez logowania", async ({ page, browser, seed }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  // The second match holds costly situations, so the guest has advice to read.
  await page.goto(`/report/${seed.matchIds[1]}`);
  const created = page.waitForResponse((r) => r.url().endsWith("/api/shares") && r.request().method() === "POST");
  await page.getByRole("button", { name: "Udostępnij" }).first().click();
  const res = await created;
  expect(res.ok()).toBe(true);
  const { path } = (await res.json()) as { path: string };
  expect(path).toMatch(/^\/s\/[\w-]+$/);

  const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const guest = await visitor.newPage();
  await guest.goto(path);
  await expect(guest.getByText("Udostępniony raport").first()).toBeVisible();
  await expect(guest.getByTestId("insight-advice").first()).toBeVisible();
  await visitor.close();
});

const NOTHING = { role: false, faceit: false, maps: false, clips: false };

test("publiczny profil gracza", async ({ page, browser, seed, profileTurn }, testInfo) => {
  void profileTurn; // held until the test ends
  const slug = `e2e-${testInfo.project.name}`;
  const save = async (enabled: boolean, show: typeof NOTHING) => {
    const res = await page.request.patch("/api/user/public-profile", { data: { enabled, slug, show } });
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { path: string }).path;
  };
  const path = await save(true, NOTHING);

  const visitor = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const guest = await visitor.newPage();
  // Without consent nothing about role, maps or clips is in the HTML, the data for the browser included.
  const hidden = await (await guest.goto(path))!.text();
  await expect(guest.getByRole("heading", { level: 1, name: "E2E Gracz" })).toBeVisible();
  await expect(guest.getByRole("button", { name: "Mecze", exact: true })).toHaveAttribute("aria-expanded", "true");
  await expect(guest.getByRole("button", { name: "Klipy", exact: true })).toHaveCount(0);
  expect(hidden).not.toMatch(/de_mirage|Mirage|Poziom FACEIT|\/report\//);
  // Polish dictionary keys are not in the page (it is bundled), so a role name can only come from the card.
  await expect(guest.locator("main")).not.toContainText(/entry|anchor|support|lurk|rotator/i);

  // The dates of the matches are listed only next to their maps.
  await guest.getByRole("button", { name: "Jak czytać: Mecze" }).click();
  await expect(guest.getByRole("region", { name: "Mecze" }).getByRole("table")).toHaveCount(0);

  await save(true, { ...NOTHING, role: true, maps: true });
  const shown = await (await guest.goto(path))!.text();
  expect(shown).toContain("Mirage");
  await expect(guest.locator("main")).toContainText(/Entry|Support|Lurk|Anchor|Rotator|Mid|AWP/);
  expect(shown).not.toMatch(/\/report\//);
  await guest.getByRole("button", { name: "Daty i ratingi meczów" }).click();
  await expect(guest.getByRole("region", { name: "Mecze" }).getByRole("table")).toContainText("Mirage");

  // The link's image is a card of its own.
  const image = await guest.locator('meta[property="og:image"]').getAttribute("content");
  expect(image).toContain(`${path}/opengraph-image`);
  const png = await guest.request.get(new URL(image!).pathname);
  expect(png.ok()).toBe(true);
  expect(png.headers()["content-type"]).toContain("image/png");
  expect(png.headers()["cache-control"]).not.toContain("immutable");

  // A shared highlight: nothing of the replay is fetched before the click, and playing it works.
  const ticks = await (await page.request.get(`/api/matches/${seed.matchIds[0]}/ticks?round=1`)).json() as { ticks: Array<{ tick: number; players: Array<{ steamId: string; name: string }> }> };
  const from = ticks.ticks[0].tick;
  const player = ticks.ticks[0].players.find((x) => x.name === "e2e_player")!;
  const clip = { from, to: from + 640, focus: from + 320, kind: "3k", kills: 3, marks: [from + 320], follow: true };
  const shared = await page.request.post("/api/shares", { data: { kind: "clip", matchId: seed.matchIds[0], steamId: player.steamId, round: 1, clip } });
  expect(shared.ok()).toBe(true);
  await save(true, { ...NOTHING, clips: true });
  const replay: string[] = [];
  guest.on("request", (r) => r.url().includes("/api/matches/") && replay.push(r.url()));
  const html = await (await guest.goto(path))!.text();
  // Who plays and in which match is not in the page; the browser asks for it on play.
  expect(html).not.toMatch(/7656\d{13}/);
  expect(html).not.toContain(seed.matchIds[0]);
  const play = guest.getByRole("button", { name: /^Odtwórz klip/ });
  await play.scrollIntoViewIfNeeded();
  await guest.waitForTimeout(1000);
  expect(replay).toEqual([]);
  await play.click();
  await expect(guest.getByRole("button", { name: /^(Pauza|Odtwórz)$/ })).toBeEnabled({ timeout: 30_000 });
  const { path: clipPath } = (await shared.json()) as { path: string };
  const source = `${path}/clip/${clipPath.split("/").pop()}`;
  expect(await (await guest.request.get(source)).json()).toEqual({ matchId: seed.matchIds[0], steamId: player.steamId });
  await save(true, { ...NOTHING, role: true, maps: true });
  // Consent withdrawn: the address answers nobody.
  expect((await guest.request.get(source)).status()).toBe(404);

  // A shut section keeps its result in the bar and stays shut after a reload.
  await guest.getByRole("button", { name: "Mecze", exact: true }).click();
  await guest.reload();
  await expect(guest.getByRole("button", { name: "Mecze", exact: true })).toHaveAttribute("aria-expanded", "false");
  await visitor.close();

  // The switches in Settings: two clicks in a row are both saved.
  await page.goto("/settings");
  const card = page.locator("#profil-publiczny");
  await expect(card.getByRole("switch", { name: "Rola" })).toHaveAttribute("aria-checked", "true");
  const writes: string[] = [];
  page.on("requestfinished", (r) => {
    if (r.url().endsWith("/api/user/public-profile")) writes.push(r.postData() ?? "");
  });
  await card.getByRole("switch", { name: "Rola" }).click();
  await card.getByRole("switch", { name: "Mapy" }).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(JSON.parse(writes[1]).show).toEqual(NOTHING);

  // A typed address waits for the button: leaving the field saves nothing.
  const address = card.getByLabel("Adres profilu");
  await address.fill(`${slug}-nowy`);
  await address.blur();
  await expect(card.getByText("stary link przestanie działać")).toBeVisible();
  await page.waitForTimeout(300);
  expect(writes.length).toBe(2);
  await card.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect.poll(() => writes.length).toBe(3);
  expect(JSON.parse(writes[2]).slug).toBe(`${slug}-nowy`);
  await expect(card.getByRole("button", { name: "Zapisz", exact: true })).toHaveCount(0);

  // An incomplete consent is refused, not guessed.
  const bad = await page.request.patch("/api/user/public-profile", { data: { enabled: true, slug, show: { role: true } } });
  expect(bad.status()).toBe(400);

  // Off again: the page and its image are gone for everyone.
  await save(false, NOTHING);
  const gone = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const after = await gone.newPage();
  expect((await after.goto(path))?.status()).toBe(404);
  expect((await after.request.get(`${path}/opengraph-image`)).status()).toBe(404);
  await page.goto("/settings");
  await expect(card.getByText(/^Każdy z linkiem zobaczy: nick/)).toBeVisible();
  await gone.close();
});
