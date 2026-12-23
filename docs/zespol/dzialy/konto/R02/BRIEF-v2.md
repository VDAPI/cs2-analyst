# Konto R02, wersja 2: poprawki po krytyku

Podstawa jak w `BRIEF.md`, plus styl A: `docs/zespol/styl/STYL.md`, klocki `src/components/studio/` (`Studio`, `StudioHeader`, `Panel`, `PanelGroup`, `StudioColumns`) i `InfoPopover` z `@/components/ui`. Przeczytaj ich kod, zanim zaczniesz. Zobacz, jak używa ich najnowszy main.

- Ekran to jedna powierzchnia z liniami. Sekcja = `Panel` z id `<ekran>.<sekcja>`; zwinięty pokazuje wynik. `Panel` odmontowuje treść po zwinięciu: to, czego nie wolno zgubić (wpisany tekst), trzymaj wyżej.
- Nie zmieniaj `src/components/ui/`, `src/components/studio/`, `src/components/layout/`, `src/components/match/`, `schema.prisma`, `globals.css`. Brakuje czegoś: napisz w raporcie.
- Bez cieni i poświaty. Najmniejszy tekst 12 px. Czerwony tylko dla błędów.
- Bez `npm run build` (4 rdzenie na kilka osób): `next dev --turbopack` na swoim porcie z `.env`, uruchomiony w tle i zamknięty po PID.
- Testy e2e dla swoich ekranów (`e2e/screens`, `e2e/flows`) dopasuj do układu, bez usuwania sprawdzeń.
- Zrzuty 1280 i 360, `deviceScaleFactor: 2`, format jpg jakość 85, do `docs/zespol/dzialy/konto/R02/img/` pod istniejącymi nazwami. Obejrzyj je sam i popraw.
- Koniec: `npx tsc --noEmit`, eslint na zmienionych plikach, właściwe `npm run test:*`, commit na swojej gałęzi bez push. Raport: co zrobione, czego nie i dlaczego, najwyżej 25 linii.
