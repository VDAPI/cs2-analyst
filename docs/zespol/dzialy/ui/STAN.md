# Dział UI (`ui`): stan

Stan na 2026-12-22. Kod aplikacji bez zmian. Czekamy na wybór stylu i oceny właściciela.

Zakres (z `PODZIAL.md`): `ui.styl`, `ui.kit`, `ui.nawigacja`, `ui.landing`, `ui.mobile`, `ui.teksty`, `ui.puste`.
Pliki: `src/components/ui/`, `src/components/layout/`, `src/components/landing/`, `src/styles/`, `DESIGN.md`.

## Zrobione
- **Runda 0** (`docs/zespol/kalibracja/R00/`): 7 obecnych ekranów na stronie ocen, uwagi krytyka w `krytyk.md`.
- **Styl R01** (`docs/zespol/styl/R01/`): kierunki A, B, C (v3, krytyk 4,0 każdy), ten sam mecz z `wspolne/dane.json`,
  działające makiety `a|b|c/makieta.html`, uwagi w `krytyk.md`. Rekomendacja: A jako baza.

## Następne kroki
1. Oceny z bazy strony (`oceny`, rundy `styl-R01` i `kalibracja-R00`) → `oceny.json`, wzorce do `GUST.md`.
2. Wybrany kierunek + jego uwagi z `krytyk.md` → `docs/zespol/styl/STYL.md` dla wszystkich działów.
3. `KARTA.md` działu, potem audyt `ui.kit`, `ui.nawigacja`, `ui.teksty`, `ui.landing`. Kod po akceptacji.

## Jak zrobić zrzuty w chmurze
Lokalny Postgres 16 i Redis, `.env` z `NEXTAUTH_URL=http://localhost:3000`, `npm ci`, `npm run setup:local`, `npm run build`,
`npx next start -p 3000`, konto test@cs2analyst.local. Playwright globalny: `NODE_PATH=$(npm root -g)`.
