# Raport R01: wspólny brief budowy

Właściciel (2026-12-23) zdjął bramkę „najpierw decyzja”: bierzemy polecane warianty i budujemy. Ma być wow, a wiedza
ma być przydatna. Decyzje: styl **A** (studio taktyczne: wnioski, rundy i mapa obok siebie, bez przewijania na 1280),
**dużo rzeczy zwijanych**, **z każdego momentu da się wejść w replay 2D**. Stała skarga: za dużo zbędnego tekstu.

## Czytaj
`CLAUDE.md`, `docs/zespol/GUST.md`, `docs/zespol/raport/KARTA.md`, `docs/zespol/raport/R00/krytyk.md` (uwagi do Twojej rzeczy),
makieta Twojej rzeczy `docs/zespol/raport/R00/makiety/<rzecz>/a-v3.html` (układ i treść są wzorcem; otwórz ją w Playwright
i obejrzyj zrzuty 1280 i 360), styl A: `docs/zespol/styl/R01/a/makieta.html`, `.claude/skills/design-system/SKILL.md`.

## Gotowe klocki (nie pisz drugi raz)
- `src/lib/findings/situations.ts`: `buildSituations(findings, match, steamId)` → sytuacje, 3 wnioski, reszta; `costlyCounts`;
  `situationHref(matchId, steamId, key)` otwiera raport na oknie tej sytuacji. Dane: `loadSituationMatch` w `player-report.ts`.
- `src/lib/findings/causes.ts`: jedna nazwa i jedna krótka rada na przyczynę (`causeName`, `causeAdvice`, klucze i18n).
- `fmtRoundTime(liveS, plantS)` (`findings/view.ts`): zegar gry. `Finding.roundTime` = sekundy od startu rundy na żywo.
  Uwaga: `roundTime` w momentach `MechanicsStats`/`AimStats` nadal zawiera freeze time; do zegara bierz `Finding`.
- `InfoPopover` i `LinkTabs` z `@/components/match` (później zamienimy import na `@/components/ui`).
- `LazyFindingClip` (klip 2D), `replayHref`, `MapThumb`, `ResultBadge`, `resultFor`, `createSideResolver`, `proText`/`formatNormValue`.
- Teksty: tylko w swoim `src/lib/i18n/messages/raport/{pl,en}/<rzecz>.ts` (te same klucze w obu), użycie `t("raport.<rzecz>.klucz")`.

## Zasady
- Ruszasz tylko pliki wymienione w swoim zleceniu i swój plik tekstów. Inne potrzeby zapisz w `docs/zespol/raport/R01/WPISY-<rzecz>.md`.
- Interfejs zależy od danych, nie od konkretnych typów błędów: dział Analiza właśnie ukrywa ok. 15 typów (bieg, skok, reakcja…)
  i zostawi ok. 11–12 błędów na gracza. Ekran ma dobrze wyglądać przy 0, 1, 3 i 20 sytuacjach.
- Nie używaj szansy wygranej w sumach pp (`winprob`, `totalCostPp`): dział ML je chowa. „Ty vs pro” pokazuje medianę pro z ≈,
  bez werdyktu „dobrze/źle”, dopóki `source !== "pro"`.
- Istniejące funkcje zostają (można przenieść do zakładki, zwinąć, schować pod (i)); nic nie znika po cichu. Lista „było → gdzie jest” w RAPORCIE.
- Mało tekstu: jedna krótka linia na blok, reszta pod (i). Pełne, naturalne polskie słowa, bez myślników „—”. Żargon CS zostaje.
- Tokeny kolorów, nie hex; `var(--on-accent)` na wypełnieniach; liczby `font-mono`; cel dotyku ≥ 44 px na telefonie; focus-visible.
- Server Components domyślnie, `"use client"` tylko dla interakcji. Bez `any`. Mało kodu: usuń stary kod, który zastępujesz.
- Ekrany: 1280×800 i 360×780, żadnego poziomego scrolla strony, bez błędów w konsoli, stany puste (stary mecz bez danych replaya,
  mecz w połowie, brak mojego SteamID w meczu).

## Środowisko
- Twój worktree: `/home/user/wt/<rzecz>` (gałąź `zespol/raport/<rzecz>-v1`, `node_modules` i `.env` gotowe). Pracuj TYLKO tam.
- Postgres i Redis działają. Baza `cs2a_vel`: prawdziwy mecz `cmxz37egc00037dgwam32xwr7` (2:8, 10 rund, gracz „Ty” = 76561198258044111;
  prędkości już poprawione) i trzy mecze testowe `cmxz2xxwl00037dozrrfi0wxc` (13:3), `cmxz2xzyf01lv7dozdlt8jpie` (7:10), `cmxz2y21f037s7doz5ggid0x4` (14:7).
  Nie zmieniaj danych w bazie. W zrzutach z prawdziwego meczu są cudze nicki: do repo i RAPORTU dawaj zrzuty z podmienionymi
  nickami (podmień tekst w DOM przed zrzutem: „Kolega 1…”, „Rywal 1…”).
- Serwer: `cd /home/user/wt/<rzecz> && NODE_OPTIONS=--max-old-space-size=2048 npx next dev -p <port>` w tle, port ze zlecenia. Zatrzymuj tylko swój
  proces. Komputer ma 4 rdzenie i 15 GB na 6 osób: nie puszczaj `next build` ani całego E2E, serwer wyłącz na końcu.
- Logowanie: `/login`, test@cs2analyst.local / test1234 (HTTP, `NEXTAUTH_URL` w `.env` jest na :3000, `AUTH_TRUST_HOST=true`; jeśli przekieruje na :3000, wróć na swój port).
- Playwright: `NODE_PATH=/opt/node22/lib/node_modules node skrypt.js`, `chromium.launch()`.

## Koniec
`npx tsc --noEmit`, `npx eslint <Twoje pliki>`, `npm run -s test:findings`, `npm run -s test:platform`, testy swojej rzeczy; dopisz do odpowiedniego
`scripts/test-*.ts` testy nowej czystej logiki; popraw specyfikacje w `e2e/` dotyczące Twojego ekranu (bez generowania zrzutów wzorcowych).
Obejrzyj własne zrzuty okiem krytyka z `docs/ZESPOL.md` §5 i popraw najsłabszy punkt, zanim oddasz. Zrzuty 1280 i 360 (dpr 2) do
`docs/zespol/raport/R01/img/<rzecz>-v1-1280.png` i `-360.png`. Commit na swojej gałęzi (trailer jak w ostatnim commicie), bez pusha.
Ostatnia wiadomość: RAPORT w formacie z `.claude/agents/specjalista.md` + lista „było → gdzie jest”.
