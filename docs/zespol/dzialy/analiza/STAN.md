# Dział 6: Silnik analizy (`analiza`) — stan 2026-12-23

**Warianty z audytu wdrożone (PR 81).** Właściciel 2026-12-23: brać to, co polecamy, i budować, bez czekania na karty.

## Co widzi gracz
Ok. 2 zgłoszenia na gracza na mecz (24 rundy) zamiast ok. 90. Pokazujemy błąd dopiero, gdy gracz wiedział dość, żeby zagrać lepiej.
- 18 typów i 7 metryk jest ukrytych w `src/lib/findings/hidden.ts`: nadal się liczą, ale nic ich nie pokazuje.
- `crosshair` i `missed_trade` mają ukryte zgłoszenia, a widoczną metrykę: ścian i komunikacji nie ma w demie, więc pojedynczego momentu nie da się uczciwie ocenić.
- „Ty vs pro” i role: mediana bez „lepiej / gorzej”, dopóki `canJudge()` (`src/lib/norms/norms.ts`) nie ma 80 próbek gracz-mecz (rola: 16).
- Ustalenie właściciela: nieodegrane entry nadal jest błędem (`entry_death`).

## Trafność (6 publicznych dem, ocena agentów, nie trenera)
| Próba | Prawdziwe | Wątpliwe | Fałszywe |
|---|---|---|---|
| Audyt R01, stare reguły (724) | 123 | 166 | 435 |
| Ślepa R02, pierwsza wersja (90, po równo na typ) | 16 | 23 | 51 |
| Ślepa R03, obecna wersja (wszystkie 39 nieocenione, 2 oceniających) | 31 zgodnie | 5 zgodnie | 0 zgodnie, 3 rozbieżne |

- Reguły powstały na tych samych 6 meczach. **Następna ślepa próba musi być z nowych dem.** Publiczne dema z 2023 (`markus-wa/cs-demos-2`) się nie nadają: w trzech nie zapisują się zabójstwa, czwarte jest nagraniem POV.
- Cena: z prawdziwych błędów z audytu zostaje 43 ze 123.
- `mate_nade` (wyjście przed granatem kolegi) nie zadziałał jeszcze na żadnym prawdziwym meczu.

## Dalej
1. Nowe dema, najlepiej z meczów właściciela: `ocena.ts --sample`, dwóch oceniających, dopiero potem luzowanie reguł. Najpierw szukać brakujących prawdziwych błędów, bo dziś wolimy pominąć niż pomylić.
2. Dwa takie same flashe w odstępie ok. 1 s to jeden błąd, dziś są dwa zgłoszenia (Raport skleja je w sytuację).
3. Flash, który oślepił też wroga i dał zabójstwo: oceniający byli zgodni, że to wątpliwy błąd (3 przypadki). Reguły nie dokładano pod 3 przypadki.
4. Role R02: potrzeba więcej dem pro (anchor psuje się na Nuke).
5. Ekonomia w `tactics.ts` (zgłosił Raport 2026-12-23), jedną zmianą po PR 94, z podbiciem `TACTICS_VERSION`:
   - `lossBonus` liczy po przegranej pistoletówce 1400 $, a w demach wpływa 1900 $. Wpływa tylko na ukryty `bad_force`.
   - `DROP_MONEY.CT` 3100 → 2900 $ (cena M4; przed zmianą sprawdzić w grze). Dziś `no_drop` u CT najwyżej coś pomija, nie zmyśla.
   - `FULL_BUY_EQUIP` (4000 $) to średnia wartość sprzętu na gracza, używa jej też `src/lib/team/antistrat.ts`. Sprawdzić, czy `FULL_BUY_CASH` z `src/lib/match/economy.ts` mierzy to samo, zanim się je połączy.

## Jak mierzyć
`narzedzia/README.md`: `ocena.ts` (trafność i liczba zgłoszeń), `moment.ts` (moment na mapie), `werdykty.json` (944 oceny; `slepa-R03` = najświeższe).
Dema: `github.com/pnxenopoulos/awpy-fixtures` (`manifest.json`). Prawa do użycia w produkcie niesprawdzone, tylko testy.
Postgres i redis lokalnie, `npm run db:push`, potem `npm run bench:parse -- <plik.dem> --keep` (6 dem ok. 1,5 min).
Audyt i werdykty: `R01/`; pomiary po zmianach: `R02/`.
