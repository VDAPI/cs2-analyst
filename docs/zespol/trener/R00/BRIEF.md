# Dział Trener, R00: audyt + koncepcje A/B/C (bez zmian w kodzie aplikacji)

Każdy specjalista: jedna rzecz. Przeczytaj ten plik, `docs/zespol/GUST.md`, `docs/ZESPOL.md` §5. CLAUDE.md masz w kontekście.

## Zasady tej rundy
- Kod aplikacji tylko czytasz. Zapisujesz wyłącznie: `docs/zespol/trener/R00/makiety/<rzecz>-{a,b,c}.html` i `docs/zespol/trener/R00/img/<rzecz>-{a,b,c}.png`. Nie commitujesz. Nie zmieniasz `kit/` ani plików innych specjalistów. Nie uruchamiasz kolejnych agentów.
- Aplikacja działa na http://localhost:3000 (test@cs2analyst.local / test1234, 12 meczów na danych testowych, 3 dema pro). Tylko do oglądania: nie zapisuj w niej nic, nie restartuj jej. Pełne zrzuty: `/tmp/shots/b/{coach,training,progress,friends,pro,plp,profile}-{1280,360}.png`, raport: `/tmp/shots/a/report-{1280,360}.png`.
- Dane testowe są sztuczne (np. celownik 94°): to nie jest błąd aplikacji. W makietach dawaj liczby realistyczne dla gracza FACEIT 5–8 i spójne między sobą.

## Założenia kierownika (do decyzji właściciela na karcie)
- /coach + /training + /progress = jeden ekran **„Trening”** w grupie „Rozwój” (`data-items="Trening,Klipy"`).
- Porada = 1 krótkie zdanie (≤ 10 słów) + liczba teraz → cel. „Dlaczego”, opis ćwiczenia i metoda liczenia pod (i) albo „Więcej”.
- Żadna funkcja nie znika bez zgody właściciela: to, co schodzi z wierzchu, ma w makiecie widoczne miejsce (rozwijane, zakładka, (i)). Propozycję wycięcia zapisz osobno w RAPORCIE.
- Najpierw drużyny, potem gracz solo. Ale nie wymyślaj nowych funkcji: układasz lepiej to, co aplikacja już liczy.

## Makieta
- Statyczny HTML: `<link rel="stylesheet" href="../kit/kit.css">`, `<body data-nav="…" data-items="…">`, treść w `<main id="main">`, na końcu `<script src="../kit/shell.js"></script>`. `data-shell="none"` dla stron publicznych. Własne style w `<style>`, kolory tylko z tokenów `var(--…)`. Klasy gotowe: patrz `kit/kit.css`.
- Obraz: `node docs/zespol/trener/R00/kit/shot.js "A · <nazwa>" <plik.html> docs/zespol/trener/R00/img/<rzecz>-a.png` (1280 i 360 px obok siebie, wypisuje liczbę słów i czy strona nie wychodzi poza szerokość).
- Widać tylko pierwsze 900 px ekranu, więc najważniejsze mieści się nad krawędzią. Cel: ≤ 90 słów na ekran w 1280 px, zero poziomego scrolla w 360 px.
- A/B/C to trzy naprawdę różne pomysły na układ i sposób użycia, nie trzy kolory. Jakość gotowego produktu: prawdziwe wykresy SVG, prawdziwe mapy (`public/maps/*.webp`), ikony SVG (`node_modules/lucide-react`), bez emoji, bez pustych pudełek.
- Obejrzyj każdy swój PNG narzędziem Read i popraw, zanim oddasz (nachodzenie, ucięty tekst, puste miejsca, literówki).

## RAPORT (ostatnia wiadomość, dokładnie tak, po polsku)
```
rzecz: trener.<rzecz>
tytul: <2–4 słowa>
opis: <max 2 krótkie zdania dla właściciela: co było źle i co proponujemy>
A: <nazwa> – <1 zdanie, plus i minus>
B: …
C: …
rekomendacja: <A|B|C> – <1 zdanie dlaczego>
slowa: teraz <n> → A <n> / B <n> / C <n>
bledy: <prawdziwe błędy znalezione w kodzie lub na ekranie, z plik:linia; sprawdzone; albo „brak”>
do_wyciecia: <propozycje dla właściciela albo „brak”>
pliki_kodu: <co trzeba będzie zmienić po akceptacji, z liczbą linii>
```
