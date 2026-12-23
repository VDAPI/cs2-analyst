/** Signs a new player up through the real screens: account, nick, solo, backup code. Returns the code. */
import { expect, type Page } from "@playwright/test";

/**
 * Context options of a visitor without an account, on an address of their
 * own: registering is limited per IP, and the whole suite runs from one.
 */
export function visitor() {
  const byte = () => Math.floor(Math.random() * 256);
  return {
    storageState: { cookies: [], origins: [] },
    extraHTTPHeaders: { "x-forwarded-for": `10.${byte()}.${byte()}.${byte()}` },
  };
}

export async function registerAccount(page: Page, email: string, password: string) {
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Hasło", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Załóż konto" }).click();
  await page.waitForURL((url) => url.pathname === "/welcome");
}

/** Ticks "I saved the code" and goes on; the code is shown only here. */
export async function saveCode(page: Page, button: "Dalej" | "Gotowe"): Promise<string> {
  const code = (await page.getByTestId("recovery-code").textContent()) ?? "";
  expect(code).toMatch(/^([A-Z2-9]{5}-){3}[A-Z2-9]{5}$/);
  const next = page.getByRole("button", { name: button });
  await expect(next).toBeDisabled();
  await page.getByLabel("Zapisałem kod").check();
  await next.click();
  return code;
}

export async function registerPlayer(page: Page, player: { nick: string; email: string; password: string }): Promise<string> {
  await page.goto("/register");
  await registerAccount(page, player.email, player.password);
  await page.getByLabel("Nick").fill(player.nick);
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Gram solo" }).click();
  const code = await saveCode(page, "Gotowe");
  await page.waitForURL((url) => url.pathname === "/matches");
  return code;
}
