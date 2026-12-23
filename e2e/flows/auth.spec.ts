/** A new player: register, land in the app, sign out; download the data and delete the account (S29). */
import { readFile } from "node:fs/promises";
import { expect, expectScreen, test } from "../fixtures";
import { registerAccount, registerPlayer, saveCode, visitor } from "../register";

test.use(visitor());

test("rejestracja, wejście do aplikacji i wylogowanie", async ({ page }, testInfo) => {
  const email = `nowy-${testInfo.project.name}-${Date.now()}@example.com`;
  await registerPlayer(page, { nick: "Nowy Gracz", email, password: "bardzo-tajne-1" });

  // A fresh account starts with what to do first (S21) and empty states, not someone else's matches.
  await page.goto("/matches");
  const start = page.getByTestId("getting-started");
  await expect(start).toBeVisible();
  await expect(start.getByRole("link", { name: "Zobacz przykładowy raport" })).toHaveAttribute("href", "/demo");
  await page.goto("/library");
  await expect(page).toHaveURL(/\/matches$/);
  await expect(start).toBeVisible();

  await page.getByRole("button", { name: "Menu konta" }).click();
  await page.getByRole("button", { name: "Wyloguj" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.goto("/matches");
  await expect(page).toHaveURL(/\/login/);
});

test("rejestracja: pokazane hasło, zajęty e-mail prowadzi do logowania", async ({ page }, testInfo) => {
  await page.goto("/register?callbackUrl=%2Fprogress");
  const password = page.getByLabel(/^Hasło/);
  await password.fill("bardzo-tajne-1");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Pokaż hasło" }).click();
  await expect(password).toHaveAttribute("type", "text");
  const email = `zajety-${testInfo.project.name}-${Date.now()}@example.com`;
  expect((await page.request.post("/api/auth/register", { data: { email, password: "bardzo-tajne-1" } })).status()).toBe(201);
  await page.getByLabel("E-mail").fill(email);
  await page.getByRole("button", { name: "Załóż konto" }).click();
  const taken = page.getByRole("alert").filter({ hasText: "Ten e-mail ma już konto" });
  await expect(taken.getByRole("link", { name: "Zaloguj się" })).toHaveAttribute("href", "/login?callbackUrl=%2Fprogress");
});

test("kapitan zaprasza, nowy gracz trafia do drużyny", async ({ page, browser }, testInfo) => {
  const id = `${testInfo.project.name}-${Date.now()}`;
  await page.goto("/register");
  await registerAccount(page, `kapitan-${id}@example.com`, "bardzo-tajne-1");
  await expect(page.getByRole("button", { name: "Wstecz" })).toHaveCount(0);
  await page.getByLabel("Nick").fill("Kapitan");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Nazwa drużyny").fill("Nocna Zmiana");
  await page.getByRole("button", { name: "Załóż drużynę" }).click();
  // The code comes before the squad's link; a reload can't show it again, so it offers a new one.
  const lost = await page.getByTestId("recovery-code").textContent();
  await page.reload();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel(/^Hasło/).fill("bardzo-tajne-1");
  await page.getByRole("button", { name: "Pokaż kod" }).click();
  expect(await saveCode(page, "Dalej")).not.toBe(lost);
  const link = page.getByTestId("squad-link");
  await expect(link).toContainText("/team/join/");
  // A personal invite: the team lists this player, the link says which one the guest is.
  const steamId = "76561198000000042";
  const invite = `${new URL((await link.textContent()) ?? "").pathname}?gracz=${steamId}`;
  await page.goto("/team");
  await page.waitForURL((url) => /^\/team\/[\w-]+$/.test(url.pathname));
  const teamApi = `/api/teams/${new URL(page.url()).pathname.split("/")[2]}`;
  const listed = async (data: object) => ((await (await page.request.patch(teamApi, { data })).json()) as { team: { extraSteamIds: string[] } }).team.extraSteamIds;
  expect(await listed({ extraSteamIds: [steamId] })).toEqual([steamId]);

  const ctx = await browser.newContext(visitor());
  const guest = await ctx.newPage();
  await guest.goto(invite);
  await expectScreen(guest, "Zaproszenie: Nocna Zmiana");
  // The link survives a detour through login.
  await guest.getByRole("link", { name: "Zaloguj się" }).click();
  await guest.waitForURL((url) => url.pathname === "/login");
  await guest.getByRole("link", { name: "Załóż konto" }).click();
  await expectScreen(guest, "Twoje konto");
  await guest.getByLabel("Nick").fill("Mateo");
  await guest.getByLabel("E-mail").fill(`mateo-${id}@example.com`);
  await guest.getByLabel(/^Hasło/).fill("bardzo-tajne-2");
  await guest.getByRole("button", { name: "Dołącz" }).click();
  await saveCode(guest, "Gotowe");
  await guest.waitForURL((url) => /^\/team\/[\w-]+$/.test(url.pathname));
  await expect(guest.getByText("Nocna Zmiana").first()).toBeVisible();
  // Joined as that player: the team no longer lists them as someone without an account.
  expect(await listed({ name: "Nocna Zmiana" })).toEqual([]);
  await ctx.close();
});

test("zapomniane hasło: kod działa raz i wylogowuje inne urządzenia", async ({ page, browser }, testInfo) => {
  const email = `zapomnial-${testInfo.project.name}-${Date.now()}@example.com`;
  const code = await registerPlayer(page, { nick: "Zapominalski", email, password: "stare-haslo-1" });

  const ctx = await browser.newContext(visitor());
  const phone = await ctx.newPage();
  const fill = async (c: string, password: string) => {
    await phone.goto("/login");
    await phone.getByRole("link", { name: "Nie pamiętam hasła" }).click();
    await phone.waitForURL((url) => url.pathname === "/recover");
    await phone.getByLabel("E-mail").fill(email);
    await phone.getByLabel("Kod zapasowy").fill(c);
    await phone.getByLabel("Nowe hasło").fill(password);
    await phone.getByRole("button", { name: "Zmień hasło" }).click();
  };
  await fill("AAAAA-AAAAA-AAAAA-AAAAA", "nowe-haslo-1");
  await expect(phone.getByRole("alert").filter({ hasText: "Zły lub zużyty kod" })).toBeVisible();
  await fill(code.toLowerCase(), "nowe-haslo-1");
  await expect(phone.getByText("Stary kod już nie działa")).toBeVisible();
  const second = await saveCode(phone, "Gotowe");
  expect(second).not.toBe(code);
  // Signed in with the new password; the first browser is signed out.
  await phone.waitForURL((url) => url.pathname === "/matches");
  expect((await phone.request.get("/api/user/export")).status()).toBe(200);
  expect((await page.request.get("/api/user/export")).status()).toBe(401);
  await fill(code, "trzecie-haslo-1");
  await expect(phone.getByRole("alert").filter({ hasText: "Zły lub zużyty kod" })).toBeVisible();
  await ctx.close();
});

test("eksport danych i usunięcie konta", async ({ page }, testInfo) => {
  const email = `rodo-${testInfo.project.name}-${Date.now()}@example.com`;
  const password = "bardzo-tajne-1";
  await registerPlayer(page, { nick: "Rodo", email, password });

  await page.goto("/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Pobierz moje dane" }).click();
  const file = await (await download).path();
  const data = JSON.parse(await readFile(file, "utf8")) as { format: string; profile: { email: string; password?: unknown } };
  expect(data.format).toBe("cs2-analyst-export");
  expect(data.profile.email).toBe(email);
  expect(data.profile).not.toHaveProperty("password");
  expect(data.profile).not.toHaveProperty("recoveryCodeHash");

  await page.getByRole("button", { name: "Usuń konto" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Usuń konto na zawsze" });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Wpisz USUŃ, aby potwierdzić").fill("USUŃ");
  await dialog.getByLabel("Hasło").fill("zle-haslo-123");
  await confirm.click();
  await expect(dialog.getByRole("alert").filter({ hasText: "Nieprawidłowe hasło" })).toBeVisible();
  await dialog.getByLabel("Hasło").fill(password);
  await confirm.click();
  await page.waitForURL((url) => url.pathname === "/");

  // The account is gone: its password no longer signs in.
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel(/^Hasło/).fill(password);
  await page.getByRole("button", { name: "Zaloguj się" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Zły e-mail lub hasło" })).toBeVisible();
});

test("nowy gracz bez linku dołącza kodem zaproszenia w pierwszych krokach", async ({ page, browser }, testInfo) => {
  const id = `${testInfo.project.name}-${Date.now()}`;
  await page.goto("/register");
  await registerAccount(page, `kapitan-kod-${id}@example.com`, "bardzo-tajne-1");
  await page.getByLabel("Nick").fill("Kapitan");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Nazwa drużyny").fill("Dzienna Zmiana");
  await page.getByRole("button", { name: "Załóż drużynę" }).click();
  await saveCode(page, "Dalej");
  const invite = (await page.getByTestId("squad-link").textContent()) ?? "";

  const ctx = await browser.newContext(visitor());
  const guest = await ctx.newPage();
  await guest.goto("/register");
  await registerAccount(guest, `piaty-${id}@example.com`, "bardzo-tajne-1");
  await guest.getByLabel("Nick").fill("Piąty");
  await guest.getByRole("button", { name: "Dalej" }).click();
  await guest.getByRole("button", { name: "Mam zaproszenie" }).click();
  const field = guest.getByLabel("Link albo kod zaproszenia");
  await field.fill("AAAAAAAAAAAA");
  await guest.getByRole("button", { name: "Dołącz" }).click();
  await expect(guest.getByText("Ten link nie działa albo drużyna jest pełna")).toBeVisible();
  await field.fill(invite);
  await guest.getByRole("button", { name: "Dołącz" }).click();
  await saveCode(guest, "Gotowe");
  await expect(guest).toHaveURL(/\/team\/[^/]+$/);
  await expect(guest.getByText("Dzienna Zmiana").first()).toBeVisible();
  await ctx.close();
});
