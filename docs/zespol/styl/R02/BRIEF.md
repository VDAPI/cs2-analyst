# Styl R02: wybrany kierunek A „Studio taktyczne” (v4)

Decyzja właściciela (2026-12-23, głosowo): „może być A, ale chciałbym, żeby dało się dużo rzeczy zwijać, żeby dało się wejść w ten replay 2D, a to nie jest replay 2D, to jest tylko podgląd mapy, tak?”

Rzecz: raport meczu drużyny. Ten sam zmyślony mecz co w R01 (`../R01/wspolne/dane.json`).

Wymagania:
1. Każda sekcja się zwija; zwinięta pokazuje w pasku swój wynik; cała zwinięta kolumna oddaje miejsce drugiej; stan jest zapamiętany.
2. Mapa na ekranie jest wyraźnie podglądem jednej chwili, a wejście do prawdziwego replay 2D jest oczywiste i otwiera tę samą rundę i chwilę.
3. Klik w rundę (kafel albo numer przy wniosku) przełącza podgląd; strzałki przechodzą po rundach.
4. Poprawki z `../R01/krytyk.md` (A): numer przy tytule, „10 m” nie styka się z „kuba”, „Palace” jaśniej, runda może mieć dwa wnioski.
5. 1280 px bez przewijania; 360 px bez poziomego paska, cele dotyku ≥ 44 px dla przycisków.

Makieta: samodzielny HTML, bez kodu aplikacji. Budżet: zero bibliotek.
