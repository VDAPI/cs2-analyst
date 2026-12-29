# Dział: Raport gracza (`raport`)

Wątek (kierownik): „Dział Raport: raport meczu gracza” · stan 2026-12-29: druga runda szlifu sześciu ekranów (próg krytyka 4,5), karty w rundzie `raport-R02`, czekają na oceny właściciela.

## Cel
Gracz w 10 sekund widzi, co go kosztowało w meczu; każda rzecz = moment w rundzie, klip 2D, jedna rada. Reszta pod (i) albo w zakładkach.

## Co jest w aplikacji
| Id | Ekran | Krytyk (R02) |
|---|---|---|
| `raport.gora` | `/report/<mecz>`, też `/demo` i link publiczny | 4,46 |
| `raport.tablica` | `/matches/<mecz>` | 4,50 |
| `raport.mechanika` | `/mechanics/<mecz>` | 4,38 |
| `raport.ekonomia` | `/economy/<mecz>` | 4,44 |
| `raport.gracz` | `/players/<gracz>` | 4,38 |
| `raport.porownanie` | `/compare/…/vs/…` | 4,46 |

Zasady kodu: `CLAUDE.md` („Findings and the report”, „Mechanics stats”, „Player profile, compare, match economy”). Czysta logika w `src/lib/findings/` i `src/lib/match/`, test `npm run test:findings`. Oceny i czego brakuje do 4,5: `R02/krytyk.md` (błędy z ostatniej oceny poprawione, bez ponownej oceny). Audyt i makiety: `R00/`.

## Czego pilnować
- Liczy się sytuacja, która coś kosztowała, nigdy surowa liczba błędów. Zero to normalny wynik.
- „Gorzej / lepiej niż pro” tylko przez `canJudge()`.
- Raport, mechanika i profil biorą liczby na tle meczu z `numbers.ts` i jednej osi (`NumberAxis`); pro tylko zmierzone.
- Czerwień tylko dla błędów, wygrana limonkowa, przegrana neutralna.

## Prośby do innych działów
- **Parser**: znacznik ticka odczytu ekonomii (dziś stary zapis sprzed końca zakupów rozpoznajemy tylko czasem, `recordedBeforeBuyEnd`); jeden próg pełnego zakupu z `FULL_BUY_CASH` (`src/lib/match/economy.ts`).
- **Analiza**: `lossBonus` w `tactics.ts` nie zna 1900 $ po przegranej pistoletówce; `DROP_MONEY.CT` 3100 $, a M4 kosztuje 2900 $; `FULL_BUY_EQUIP` jak wyżej.
- **UI**: rzadki błąd hydratacji React #418 na różnych ekranach, także na main bez tej zmiany (2 razy na ok. 2500 wejść). Tryb dev pokazał raz inny `useId` w `InfoPopover` na serwerze i w przeglądarce; czy to ta sama przyczyna, nie wiadomo.

- **Parser**: zapis kupionych broni na gracza i rundę (ekonomia zna dziś tylko kwoty).
- **Analiza**: próg 2,8 s w „Giniesz sam” i kolega, który zginął chwilę wcześniej obok; śmierć przy 5v1 w wygranej rundzie liczona jako kosztowna; `duelsUnseen` liczy też pojedynki rozpoczęte przez gracza.
- **UI**: `Panel` zamknięty od początku; `--warning` i `--t-gold` prawie takie same; `formatDate` zawsze po polsku.
- **Mapy**: granice stref Mirage przy connectorze i Palace; nazwy raz po polsku, raz po angielsku.

## Wznowienie
1. Oceny z bazy strony (runda `raport-R02`): ≥ 80 zostaje, niżej poprawka.
2. Lista „Czego brakuje do 4,5” z `R02/krytyk.md`.
3. Sprawdzić na demach właściciela (ok. 29 grudnia): dogrywka, mecz na 24 rundy, stare mecze bez `Round.liveTick`.
