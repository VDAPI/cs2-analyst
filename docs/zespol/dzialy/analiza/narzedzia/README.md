# Narzędzia działu Analiza

## ocena.ts: czy detektory są lepsze?
Liczy zgłoszenia 6 prawdziwych meczów bieżącym kodem (w pamięci, baza tylko do odczytu, ok. 15 s) i sprawdza, które
z ocenionych w audycie zostają. Dobra zmiana: fałszywe spadają, prawdziwe zostają.

```bash
export DATABASE_URL=postgresql://cs2analyst:cs2analyst@localhost:5432/cs2vel
T=docs/zespol/dzialy/analiza/narzedzia/ocena.ts
npx tsx $T --przed docs/zespol/dzialy/analiza/R02/przed.json   # tabela „przed → po”
npx tsx $T --src /home/user/wt/aim --out wynik.json             # kod z innego worktree, wynik do JSON
npx tsx $T --lista                                              # znikające prawdziwe i zostające fałszywe
npx tsx $T --sample 60 --seed 1 --out proba.json                # nowa próba do ślepej oceny
```

- `pro/24`, `publ./24`: zgłoszeń na gracza na 24 rundy. `a/b`: zostaje a z b ocenionych.
- Dopasowanie: mecz, gracz, typ (moving_shot, late_strafe i air_shot to jedna seria), tick ± 2 s. Jedno zgłoszenie
  przypada najwyżej jednemu werdyktowi. Rundy nie porównujemy, bo numer może się przesunąć po ponownym wczytaniu dema.
- Typy z `src/lib/findings/hidden.ts` (eksport `Set` albo tablica nazw) mają dopisek „(ukryty)” i nie wchodzą do wiersza
  „WIDOCZNE DLA GRACZA”, próby kontrolnej, `--lista` ani `--sample`.
- `--sample` pomija wszystko, co leży ± 2 s od ocenionego momentu. Losuje po równo na typ, nie proporcjonalnie, więc
  odsetek trafnych licz osobno dla typu i waż polem `nieocenione`.
- Po zmianie schematu Prisma w `--src` potrzebny jest jego `prisma generate` i baza z nowymi kolumnami.

## werdykty.json
944 ręcznie ocenionych zgłoszeń. `set: "audyt"` = 724 z audytu R01 (123 prawdziwe, 166 wątpliwych, 435 fałszywych),
`"kontrolna"` = 91 dobranych spośród zostających w wariantach, więc nie wolno liczyć z nich ogólnej trafności.
`second` = druga, ślepa ocena (58). `match` = nazwa pliku dema bez `.dem`, `target` = wróg w zgłoszeniu.
Progi dobierano na tych samych momentach: wynik potwierdza dopiero nowa próba z `--sample`.
`"slepa-R02"` = 90 wylosowanych po zmianie reguł, ocenionych bez znajomości reguł (16 prawdziwych, 23 wątpliwe, 51 fałszywych):
to jest uczciwa miara pierwszej wersji reguł. Wynik na zbiorze `audyt` jest zawyżony, bo na nim dobierano reguły.
`"slepa-R03"` = wszystkie 39 dotąd nieocenionych zgłoszeń drugiej wersji, dwóch niezależnych oceniających (`verdict` = surowszy, `second` = drugi):
obaj prawdziwe 31, obaj wątpliwe 5, rozbieżne 3. To wciąż te same 6 meczów, na których powstały reguły, więc następną próbę bierz z nowych dem.

## normy.ts
Środek każdej metryki na demach z bazy testowej, pro obok pozostałych. Zapisuje próbki norm, więc nie na bazie z danymi.

## moment.ts, predkosc.ts
Moment z bazy na radarze (PNG) i kontrola prędkości w klatkach; użycie w nagłówku plików.
