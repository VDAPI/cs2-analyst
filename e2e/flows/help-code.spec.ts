/** A player lost the password and the backup code: an admin issues a one-time code, the player sets a new password with it. */
import { expect, expectNoHorizontalScroll, test } from "../fixtures";
import { registerPlayer, saveCode, visitor } from "../register";

test("administrator wydaje kod graczowi bez kodu zapasowego", async ({ page, browser }, testInfo) => {
  const email = `zgubil-${testInfo.project.name}-${Date.now()}@example.com`;
  const ctx = await browser.newContext(visitor());
  const player = await ctx.newPage();
  await registerPlayer(player, { nick: "Zgubił", email, password: "stare-haslo-1" });

  await page.goto(`/admin/users?q=${encodeURIComponent(email)}`);
  await page.getByRole("button", { name: `Edytuj ${email}` }).click();
  const help = page.getByRole("region", { name: "Zapomniane hasło" });
  await help.getByRole("button", { name: "Wydaj kod" }).click();
  await expect(help.getByText(email)).toBeVisible();
  await help.getByRole("button", { name: "Tak, wydaj kod" }).click();
  const code = (await help.getByTestId("recovery-code").textContent()) ?? "";
  const mail = decodeURIComponent((await help.getByRole("link", { name: "Napisz do gracza" }).getAttribute("href")) ?? "");
  expect(mail).toContain(`mailto:${email}?`);
  expect(mail).toContain(code);
  expect(mail).toContain("/recover");
  await expect(help.getByText(email)).toBeVisible();
  // The code is shown once: nothing next to it closes the row.
  await expect(page.getByRole("button", { name: `Edytuj ${email}` })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Zapisz" })).toBeHidden();
  await help.getByRole("button", { name: "Kopiuj wiadomość" }).click();
  await expectNoHorizontalScroll(page);
  await help.getByRole("button", { name: "Gotowe" }).click();
  await expect(help.getByText(/Kod czeka na gracza · wydany .*e2e@cs2analyst\.local/)).toBeVisible();

  // The player still has a signed-in device: it says so, in case someone else asked.
  await player.goto("/matches");
  await player.getByRole("button", { name: /Powiadomienia/ }).first().click();
  await expect(player.getByText("Wydaliśmy kod do twojego hasła")).toBeVisible();

  const phoneCtx = await browser.newContext(visitor());
  const phone = await phoneCtx.newPage();
  await phone.goto("/recover");
  await phone.getByLabel("E-mail").fill(email);
  await phone.getByLabel("Kod zapasowy").fill(code);
  await phone.getByLabel("Nowe hasło").fill("nowe-haslo-1");
  await phone.getByRole("button", { name: "Zmień hasło" }).click();
  expect(await saveCode(phone, "Gotowe")).not.toBe(code);
  await phone.waitForURL((url) => url.pathname === "/matches");
  expect((await player.request.get("/api/user/export")).status()).toBe(401);

  await page.reload();
  await page.getByRole("button", { name: `Edytuj ${email}` }).click();
  await expect(help.getByText(/Kod użyty/)).toBeVisible();
  await phoneCtx.close();
  await ctx.close();
});

test("kod: nie dla administratora, nie bez uprawnień", async ({ page, browser, seed }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-flows", "one run is enough");
  expect((await page.request.post(`/api/admin/users/${seed.userId}/help-code`)).status()).toBe(409);
  const ctx = await browser.newContext(visitor());
  const guest = await ctx.newPage();
  expect((await guest.request.post(`/api/admin/users/${seed.userId}/help-code`)).status()).toBe(403);
  await ctx.close();
});
