# Dział Trener i rozwój (`trener`): stan

2026-12-22: audyt R00 gotowy, bez zmian w kodzie aplikacji. Czekamy na oceny i decyzje właściciela na stronie ocen (runda `trener-R00`).
- Karta działu: `docs/zespol/trener/KARTA.md`. Runda: `docs/zespol/trener/R00/` (`karty.json`, `makiety/`, `img/`, `kit/`, `BRIEF.md`, `V2.md`).
- Makiety po krytyku (przeszły ≥ 4.0): `plan-a` 4.2, `ai-a` 4.2, `ai-raport` 4.0, `postep-a` 4.0, `pro-a` 4.0, `znajomi-a` 4.4, `profil-a` 4.2. Pozostałe warianty odpadły i zostają tylko w repo.
  Po ocenie wprowadzono poprawki krytyka (wspólne liczby, zakładki, kolejność celów); trzeciej oceny nie było.

## Decyzje do właściciela
1. /coach + /training + /progress = jeden ekran „Trening” (Dziś / Porady / Postęp).
2. „Graj jak pro” + „Normy pro” = „Ty vs pro”; bez dem pro żadnych szacunków na tym ekranie.
3. Cel tygodnia zamrożony w poniedziałek, jeden na metrykę.
4. Rady ≤ 10 słów, „refrag” zamiast „odegrać”.
5. Karta „Trener AI” w raporcie scalona z „Top 3” (razem z działem Raport).
6. Profil: rola, poziom, mapy i klipy tylko za zgodą, osobne przełączniki.

## Błędy znalezione w kodzie (szczegóły)
Sprawdzone przez kierownika w kodzie:
- `src/app/u/[slug]/page.tsx:50`: profil nie sprawdza `all.how`, a `src/lib/progress/identity.ts:64` zwraca najczęstszego gracza z dem (cudze statystyki pod nazwą konta).
- `src/app/u/[slug]/page.tsx:62` i `:145`: aktywny link raportu trafia na publiczny profil.
- `src/app/(dashboard)/progress/page.tsx:127–141`: cele konta oceniane meczami wybranego gracza i zapisywane.
- `src/lib/coach/persist.ts:181`: zmiana gracza kasuje `doneDays`.
Zgłoszone przez specjalistów, do potwierdzenia przy naprawie:
- `src/lib/progress/badges.ts:150`: postęp „Czysty mecz” zdradza liczbę błędów.
- `src/lib/coach/plan.ts:39,129,257`: dwa wzory na cel, cel liczony od bieżącej średniej.
- `src/lib/friends/ranking.ts:61`, `challenges.ts:106`: brak progu liczby prób; `load.ts:214`: ranking bierze też gracza dobranego po częstości.
- `src/lib/progress/metrics.ts:84,92,104`: cele ostrzejsze niż P25/P75 pro z `src/lib/norms/reference.ts`.
- `src/app/(dashboard)/play-like-pro/page.tsx:92,313–326`: cicha zmiana mapy, kolor bez tolerancji, podpis „Pro: rola” przy normie wszystkich pro.
- `src/components/roles/spots-map.tsx:59`: pro pod punktami gracza.
- `src/components/layout/app-shell.tsx:18`: `<main>` bez `relative`, ukryte napisy `sr-only` wydłużają stronę /progress (sprawdzone w przeglądarce).
- `src/lib/i18n/messages/pl.ts:671`: odmiana „3 przeanalizowanych meczów”.
- `src/lib/coach/ai.ts`: brak limitu słów w schemacie, tekst ucinany po znakach.

## Następny krok
Oceny ≥ 80 → budowa. Kolejność: naprawy prywatności, zamrożony cel, ekran „Trening”, „Ty vs pro”, profil, znajomi.
