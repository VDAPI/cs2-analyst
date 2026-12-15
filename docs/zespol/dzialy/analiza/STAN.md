# Dział 6: Silnik analizy (`analiza`) — stan

Wątek otwarty 2026-12-15 18:53 PL, 7 minut przed twardym końcem o 19:00. Zrobiona tylko ta karta startowa:
**audytu nie było, kodu nie zmieniano, na stronie ocen nie ma kart.**

## Cel
Trafność detektorów: mniej fałszywych błędów, ocena wg tego, co gracz mógł wiedzieć (dźwięk, widoczność, info drużyny),
nie wg widoku z góry.

## Pliki działu (rozmiar w liniach)
| Plik | Linie |
|---|---|
| `src/lib/analysis/aim.ts` | 1111 |
| `src/lib/analysis/tactics.ts` | 1003 |
| `src/lib/analysis/utility.ts` | 782 |
| `src/lib/analysis/movement.ts` | 439 |
| `src/lib/roles/roles.ts` (+ effective, persist, view, report-role) | 477 (+615) |
| `src/lib/norms/norms.ts` (+ build, persist, view, ranks) | 428 (+643) |

Pliki działu 4 (`places`, `sites`, `lineups`) nie są nasze.

## Specjaliści (planowani, każdy jedna rzecz)
- `analiza.trafnosc` — NAJPIERW: zestaw prawdziwych dem + ręcznie oznaczone momenty (prawdziwy / fałszywy błąd). Bez tego reszta to zgadywanie.
- `analiza.mechanika` — ruch, counter-strafe (`movement.ts`).
- `analiza.aim` — pojedynki, reakcja, pierwsza kula (`aim.ts`).
- `analiza.utility` — granaty (`utility.ts`).
- `analiza.taktyka` — trade, rotacje, clutch, ekonomia (`tactics.ts`).
- `analiza.role` — role i pozycje (`src/lib/roles/`).
- `analiza.normy` — normy pro/rang (`src/lib/norms/`).
- krytyk — rubryka z `docs/ZESPOL.md` §5, średnia ≥ 4/5.

## Faza 0 (audyt bez zmian w kodzie) — po wznowieniu
1. `analiza.trafnosc`: na 2–3 demach (seed + pro demo) wypisać wszystkie Findings; próbkę ~30 sprawdzić w replayu 2D. Wynik: odsetek fałszywych na typ.
2. Każdy specjalista: typy swojego obszaru z odsetkiem fałszywych, 3 najgorsze przypadki (zrzut klipu 2D), przyczyna.
3. Karty na stronę ocen (artefakt 89aabfcd-…, `docs/zespol/STRONA.md`): na typ błędu warianty A (zaostrzyć próg), B (wyciszyć pod (i)), C (usunąć typ), z rekomendacją.
4. Pytanie do właściciela przy wznowieniu: które typy błędów są najbardziej irytujące / niewiarygodne (od nich zacząć).

Zmiany w kodzie dopiero po akceptacji właściciela. Każda zmiana detektora = bump jego `*_VERSION`.
