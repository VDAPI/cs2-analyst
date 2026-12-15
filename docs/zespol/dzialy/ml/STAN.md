# Dział ML: stan (2026-12-15, 19:00 PL)

Wątek „Dział ML: lepszy model” otwarty 18:53 PL, praca zatrzymana o 19:00 (koniec kredytów na ten tydzień). Kod aplikacji bez zmian.

## Co już wiemy (przegląd 13.10, /mnt/project-files/ml/przeglad-ml-2026-10-13.md, PR #38, #39)
- Cechy bez wycieku, podział po meczach, bramka „pobij prior”, monotoniczność, wierny eksport LightGBM do TS.
- Prior dopasowany do 1558 meczów ESTA (CS:GO): logloss 0,437, ECE 0,011 na holdoucie. To nadal CS:GO, nie CS2.
- Trener aplikacji potrzebuje ≥ 20 meczów; na danych właściciela (świeża baza, mało dem pro CS2) model praktycznie = prior.
- Kod: `src/lib/winprob/` ok. 2000 linii (12 plików), trener `ml/cs2ml/` (data, train, export, server).

## Specjaliści (z PODZIAL.md) + krytyk
1. `ml.dane` — dane pro CS2: skąd legalnie (nie HLTV-scraping), import, ile meczów trzeba.
2. `ml.model` — trening i kalibracja na CS2, wykres kalibracji (pewność vs trafność).
3. `ml.koszt` — koszt błędu w pp: czy liczby są wiarygodne i zrozumiałe, mniej tekstu.
4. `ml.pro` — „co zrobiłby pro”: czy k-najbliższych sytuacji daje sensowną radę.
5. `ml.wykres` — wykres szansy wygranej rundy w raporcie/replay.
Krytyk: rubryka z docs/ZESPOL.md §5, średnia ≥ 4/5.

## Następny krok po wznowieniu (faza 0, bez zmian w kodzie)
- Audyt: ile meczów CS2 jest w bazie, jaki model jest aktywny (/admin/ml), wykres kalibracji, przykładowe koszty błędów na 3 meczach.
- Karty A/B/C na stronę ocen (artefakt 89aabfcd-…), każda z wykresem.
- Pierwsze pytanie do właściciela: skąd bierzemy dema pro CS2 (A: właściciel wgrywa ręcznie paczkę ~50 dem, B: publiczne zbiory CS2 jeśli są na licencji, C: zostajemy przy priorze ESTA + uczymy się z dem użytkowników).
- Wątpliwość do sprawdzenia: czy „co zrobiłby pro” i koszt w pp w ogóle dają graczowi wartość, czy to „lanie wody” (zasada: każda funkcja musi zasłużyć na miejsce).
