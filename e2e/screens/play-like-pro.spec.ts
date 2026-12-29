/** S24, R01: the report names the player's role, and "Ty vs pro" compares them with pros, a rank or one player. */
import { expect, expectCanvasPainted, expectNoHorizontalScroll, test } from "../fixtures";

test("raport mówi, jaką rolę grał gracz, i prowadzi do porównania z pro", async ({ page, seed }) => {
  await page.goto(`/report/${seed.matchIds[0]}?tab=role`);
  const card = page.getByTestId("role-card").filter({ visible: true });
  await expect(card).toBeVisible();
  await expect(card.getByText(/^Grałeś jako .+ na Mirage$/)).toBeVisible();
  await expect(card.getByRole("table")).toBeVisible();
  await card.getByRole("link", { name: /Porównaj z zawodowcem/ }).click();
  await expect(page).toHaveURL(/\/play-like-pro\?map=de_mirage/);
  await expect(page.getByRole("heading", { level: 1, name: "Ty vs pro" })).toBeVisible();
});

test("ty vs pro: różnice, pozycje i czasy; strona zmienia się w miejscu", async ({ page }) => {
  await page.goto("/play-like-pro?map=de_mirage&side=T");
  await expect(page.getByRole("heading", { name: "Największe różnice" })).toBeVisible();
  await expect(page.getByTestId("vs-pro-times")).toContainText("Pierwsza walka");
  await expectCanvasPainted(page, "[aria-label^='Pozycje 20 s'] canvas");

  await page.getByRole("radio", { name: "CT" }).click();
  await expect(page).toHaveURL(/side=CT/);
  await expect(page).toHaveURL(/map=de_mirage/);
});

test("ty vs pro: T/CT przy mapie zmienia tylko mapę, a role nie mają filtra porównania", async ({ page }) => {
  await page.goto("/play-like-pro");
  const onMap = page.getByRole("radiogroup", { name: "Strona na mapie" });
  await expect(onMap.getByRole("radio", { name: "CT" })).toHaveAttribute("aria-checked", "true");
  await onMap.getByRole("radio", { name: "T", exact: true }).click();
  await expect(onMap.getByRole("radio", { name: "T", exact: true })).toHaveAttribute("aria-checked", "true");
  await expect(page).toHaveURL(/\/play-like-pro$/);
  await expect(page.getByRole("radiogroup", { name: "Strona", exact: true }).getByRole("radio", { name: "Obie" })).toHaveAttribute("aria-checked", "true");

  await page.getByRole("link", { name: "Role", exact: true }).click();
  await expect(page).toHaveURL(/tab=role/);
  await expect(page.locator("main details[open]")).toHaveCount(1);
  // The player's role: how often, and their numbers next to the pros'.
  const roles = page.getByTestId("vs-pro-roles");
  await expect(roles.locator("summary").first()).toContainText(/\d+ z \d+ mecz/);
  await expect(roles.getByRole("table").first()).toContainText("Ty");
  await expect(roles.getByText(/^Pozostałe role/)).toBeVisible();
  await expect(page.getByRole("group", { name: "Porównanie" })).toHaveCount(0);
});

test("mapa bez danych zostaje wybrana, ekran mówi, że ich nie ma", async ({ page }) => {
  await page.goto("/play-like-pro?map=de_nuke");
  // By role: while the page streams in, React keeps a hidden second copy of it.
  await expect(page.getByRole("combobox", { name: "Mapa" })).toHaveValue("de_nuke");
  await expect(page.getByText("Brak twoich meczów na tej mapie i stronie.")).toBeVisible();
  await expect(page.getByTestId("vs-pro-times")).toHaveCount(0);
  await page.getByRole("link", { name: "Pokaż wszystkie mecze" }).click();
  await expect(page.getByRole("heading", { name: "Największe różnice" })).toBeVisible();
});

test("ty vs pro: jedno demo pro to mała próba, więc nic nie jest oceniane", async ({ page }) => {
  await page.goto("/play-like-pro");
  await expect(page.getByText("mała próba")).toHaveCount(1);
  await expect(page.getByTestId("vs-pro-score")).toHaveCount(0);
  await expect(page.getByTestId("vs-pro-diffs").getByText("lepiej →")).toBeVisible();
});

test("ty vs pro: role zawsze względem pro, także po wejściu z porównania z rangą", async ({ page }) => {
  await page.goto("/play-like-pro?vs=rank&rank=all&tab=role");
  const header = page.locator("main header").first();
  await expect(header).toContainText(/Ty: \d+ mecz/);
  await expect(header).toContainText(/Pro: \d+ występ/);
  await expect(header).not.toContainText("Wszyscy");
  await expect(page.getByTestId("vs-pro-score")).toHaveCount(0);
  // The choice waits for the way back.
  await page.getByRole("link", { name: "Porównanie", exact: true }).click();
  await expect(page).toHaveURL(/vs=rank/);
  await expect(header).toContainText(/Wszyscy: \d+ występ/);
});

test("stary adres /pro otwiera normy z zachowaniem filtrów", async ({ page }) => {
  await page.goto("/pro?map=de_mirage&side=CT");
  await expect(page).toHaveURL(/\/play-like-pro\?map=de_mirage&side=CT&tab=normy$/);
  await expect(page.getByRole("link", { name: "Normy", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("table").first()).toBeVisible();
  await expectNoHorizontalScroll(page);
  // The first two sections are open, the rest shut.
  await expect(page.locator("main section[data-open=true]")).toHaveCount(2);
  await page.getByRole("button", { name: "Wybierz rangę" }).click();
  await page.getByRole("button", { name: "Wszyscy", exact: true }).last().click();
  await expect(page).toHaveURL(/rank=all/);
  await expect(page).toHaveURL(/tab=normy/);
});
