# Dział: Raport gracza (`raport`)

Wątek (kierownik): „Dział Raport: raport meczu gracza” · stan 2026-12-23: sześć ekranów zbudowanych w stylu A (PR 94), karty w rundzie `raport-R01`, czekają na oceny właściciela.

## Cel
Gracz w 10 sekund widzi, co go kosztowało w meczu; każda rzecz = moment w rundzie, klip 2D, jedna rada. Reszta pod (i) albo w zakładkach.

## Co jest w aplikacji
| Id | Ekran | Krytyk |
|---|---|---|
| `raport.gora` | `/report/<mecz>`, też `/demo` i link publiczny | 4,0 |
| `raport.tablica` | `/matches/<mecz>` | 4,2 |
| `raport.mechanika` | `/mechanics/<mecz>` | 4,0 |
| `raport.ekonomia` | `/economy/<mecz>` | 4,2 |
| `raport.gracz` | `/players/<gracz>` | 4,0 |
| `raport.porownanie` | `/compare/…/vs/…` | 4,0 |

Zasady kodu: `CLAUDE.md` („Findings and the report”, „Mechanics stats”, „Player profile, compare, match economy”). Czysta logika w `src/lib/findings/` i `src/lib/match/`, test `npm run test:findings`. Oceny i drobne uwagi: `R01/krytyk.md`. Audyt i makiety: `R00/`.

## Czego pilnować
- Liczy się sytuacja, która coś kosztowała, nigdy surowa liczba błędów. Zero to normalny wynik.
- „Gorzej / lepiej niż pro” tylko przez `canJudge()`.
- Raport i profil biorą liczby na tle pro z jednego komponentu (`ProNumbers`).
- Czerwień tylko dla błędów, wygrana limonkowa, przegrana neutralna.

## Prośby do innych działów
- **Parser**: znacznik ticka odczytu ekonomii (dziś stary zapis sprzed końca zakupów rozpoznajemy tylko czasem, `recordedBeforeBuyEnd`); jeden próg pełnego zakupu z `FULL_BUY_CASH` (`src/lib/match/economy.ts`).
- **Analiza**: `lossBonus` w `tactics.ts` nie zna 1900 $ po przegranej pistoletówce; `DROP_MONEY.CT` 3100 $, a M4 kosztuje 2900 $; `FULL_BUY_EQUIP` jak wyżej.
- **UI**: rzadki błąd hydratacji React #418 na różnych ekranach, także na main bez tej zmiany (2 razy na ok. 2500 wejść). Tryb dev pokazał raz inny `useId` w `InfoPopover` na serwerze i w przeglądarce; czy to ta sama przyczyna, nie wiadomo.
- **Drużyna**: `playerSpotStats` w `spot-stats.ts` nie ma już wywołań.

## Wznowienie
1. Oceny z bazy strony (runda `raport-R01`): ≥ 80 zostaje, niżej poprawka.
2. Drobne uwagi z `R01/krytyk.md`, zaczynając od przejścia z liczby do momentów.
3. Sprawdzić na demach właściciela (ok. 29 grudnia): dogrywka, mecz na 24 rundy, stare mecze bez `Round.liveTick`.
