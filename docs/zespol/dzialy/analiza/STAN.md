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
5. Ekonomia poprawiona (`src/lib/analysis/money.ts`): ceny, próg pełnego zakupu na stronę i premia za przegraną.
   Zwycięstwo nie zeruje premii, tylko obniża następną o jeden stopień względem ostatniej (96 ze 100 wypłat w 6 demach, zerowanie 86).
   Do zrobienia u innych: `FULL_BUY_EQUIP` 4000 $ zostało tylko dla
   `src/lib/team/antistrat.ts` (Drużyna), ekran ekonomii ma 3750 $ CT i 3550 $ T.
6. Szacunki pro usunięte z całej strony: liczba „pro” jest tylko z pomiaru, bez dem pro nie ma jej wcale. Dlaczego: `R02/normy.txt`
   (czas do obrażeń 203 ms zamiast 550, pre-aim 77% zamiast 42, molotov 1 HP zamiast 7).
7. „Strzały w ruchu” były zawyżone dwa razy (pro 40%, teraz 20%): prędkość przy strzale to ruch z ostatniego ticku, więc zaraz po
   zatrzymaniu jest jeszcze 70–110 u/s, a gra daje już pełną celność. Teraz rozstrzyga celność z dema (`firedMoving`).
8. Uwagi Raportu (R02): „giniesz sam” odpada, gdy kolega padł obok do 15 s wcześniej albo gdy najbliższy mógł dobiec w 3 s; śmierć przy
   przewadze 3+ w wygranej rundzie nie jest kosztowna; „bez widoczności wroga” liczy tylko pojedynki zaczęte przez wroga.
   Sprawdzone i odrzucone: „wygrywasz stojąc / w ruchu” (karabiny, 6 dem: 67% i 61%). Gracz ma ok. 3 walki w ruchu na mecz, więc
   to nie jest liczba na jeden mecz.

## Jak mierzyć
`narzedzia/README.md`: `ocena.ts` (trafność i liczba zgłoszeń), `moment.ts` (moment na mapie), `werdykty.json` (944 oceny; `slepa-R03` = najświeższe).
Dema: `github.com/pnxenopoulos/awpy-fixtures` (`manifest.json`). Prawa do użycia w produkcie niesprawdzone, tylko testy.
Postgres i redis lokalnie, `npm run db:push`, potem `npm run bench:parse -- <plik.dem> --keep` (6 dem ok. 1,5 min).
Audyt i werdykty: `R01/`; pomiary po zmianach: `R02/`.
