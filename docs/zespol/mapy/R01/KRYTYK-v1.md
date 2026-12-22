# Krytyk, v1 → poprawki do v2 (próg: średnia ≥ 4 i nic < 3)
Średnie v1: callouty A 3,4 · B 3,2 · C 3,8 | radary A 3,8 · B 3,2 · C 3,4 | heatmapy A 3,8 · B 3,6 · C 3,4 | granaty A 3,6 · B 3,6 · C 3,4 | lineupy A 3,0 · B 3,4 · C 3,4

## callouty
A: (1) dodaj „+ Strefa” (dzisiejsze „Narysuj strefę” zniknęło). (2) 360: „Usuń” i przełącznik Nazwy/CT/T pod „⋯”. (3) bez stałego panelu lupy na 1280; na 360 lupa tylko podczas przeciągania; bez napisu „Przyciągnięto”. (4) lime tylko „Zapisz”, róg fioletowy/biały. (5) 360: rogi ≥ 36 px od siebie (zbliżenie). (6) 1280: rozwinięta tylko „Pozycja CT”, wejścia T w jednej linii. (7) gdzie przełącznik Góra/Dół i przywracanie ukrytych stref.
B: (1) etykiety Con/Short/Window na właściwych polach. (2) A 21 rozdziel. (3) 360: mapa większa.
C: (1) podświetl też pole Rampa A. (2) osobne wiersze „CT Spawn 14”, „Bez pozycji 5” zamiast „7+14”/„Bez”. (3) podział „9 od Market · 5 od A” to ręczny próg: oznacz przykład. (4) próg liczby meczów dla „Do poprawy”.
Audyt: 26 etykiet, nie 27; koszt A+C = L (pole siatki → wielokąt, `!teamId` w callout-map.tsx:287); co dzieje się z sąsiadem po przesunięciu granicy; kolejność: 0 zones:export + hitAt, 1 mapa z C, 2 edytor A, 3 lista luk.
## radary
A: (1) „dziś” pokaż jak na heatmapach (szary 0,5), nie kolor z lineupów. (2) dwa osobne kadry: Mirage na całą szerokość i Nuke dwa poziomy (nie „Mirage 2:8” nad Nuke). (3) wynik w kolorach stron. (4) grot przy ofierze na liniach. (5) 360: góra i dół Nuke w tej samej skali, jeden pod drugim. (6) 360: widać, że miniatur jest więcej. (7) napis „nowy” nie nachodzi na Dust 2.
B: (1) bez plątaniny linii. (2) „Inne 9”. (3) nachodzące napisy. (4) usuń kafel „zoom 4×”.
C: (1) mapy dalej różne kolorem. (2) 360: okienko „góra” nie zasłania. (3) koszt min. M; `ctx.filter` w Safari niepewny.
Audyt: kontrast zmierz na replayu i heatmapach, nie /callouts; TOOL_CANVAS_SIZE=1024 → większy plik nic nie da bez zmiany płótna, 2048 px razem z nią; koszt A = L, pliki wspólne przez WPISY; podziel na (1) styl+ramka+jedno krycie (2) kadr+płótno+poziomy.
## heatmapy
A: (1) porównanie ze średnią drużyny (36%), nie z 50%; minimum ok. 10 prób; przy jednym meczu same liczby, kolor w widoku zbiorczym (przykład). (2) 360: „+7 ▸” i pełna legenda. (3) jeden próg w aplikacji ze `spotVerdict` (src/lib/team/spot-stats.ts:22-31).
B: „inne 6”; etykieta Underpass przy kropce. C: skala wykresu; nawyk dopiero od ok. 6/9. Audyt: kim są „Nasi” bez drużyny.
## granaty
A: (1) smoki neutralne i poza „działa” (38 z 84 bez smoków). (2) 360: podpis przy swoim kółku. (3) lista: pasek działa/pusty/w swoich + 8/18, ikony po rozwinięciu; < 5 rzutów bez koloru. (4) „+2”, „+ reszta”.
B: robić z działem Replay. C: „bez efektu” neutralnie zamiast czerwonego „na marne”; połącz dwa „Top Mid”; grupuj po strefie; molotov w swoich osobno.
Kolejność: naprawa „skąd” → detektor smoków → ekran.
## lineupy
Wszystkie: (1) złe miejsce i czas rzutu (naprawione w dane.js). A: (2) usuń „Wklej w konsoli…”. (3) usuń kafelek „Celuj”, powiększ „Stań”. (4) „Trenuj” ukryte przy rzutach w biegu / 1 próbie, liczba rzutów przy każdej drodze, „Pro” ukryte przy 0.
C: (5) „3 powtarzalne · 10 do sprawdzenia”; pudło → szare „inny”; wynik 2:8 w kolorach. B: (6) liczba rzutów zamiast ✓, „umie” od 3; 360 liczby dla widocznej grupy; ucięte „CT Spa…”.
Kolejność: stały klucz i prawdziwe miejsce startu → C → A → B.
