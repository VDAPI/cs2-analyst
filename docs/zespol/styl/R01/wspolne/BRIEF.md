# Przewodnik stylu v2: wspólny brief dla A, B i C

Kierunki mają różnić się **tylko stylem**, więc wszystkie pokazują ten sam mecz: `dane.json` (nie zmieniaj liczb, nie dopisuj nowych).

- **Radar**: prawdziwy `public/maps/de_mirage_radar.webp` (ścieżka względna), szary i przyciemniony jak w aplikacji
  (`filter: grayscale(1) brightness(...)`). Mapa zajmuje w pliku x 100–945, y 155–875: przytnij puste marginesy.
  Pozycje, linia zabójstwa i odległość vex → kuba wg `moment`. Callouty max 5, po przeskalowaniu min. 11 px, bez kolizji.
- **Bez liczb z modelu** (szansa rundy, pp): właściciel uważa model za słaby. Fakty: wygrane/przegrane, liczba sytuacji, metry, pro.
- **Kolejność 360 px**: wynik → wnioski → rundy → radar. Kierunek C może mieć radar przed wnioskami.
- **Oś rund**: najmocniejszy sygnał = wygrana/przegrana; strona i zakup słabiej; rundy z wniosków oznaczone kolorem wniosku. Wszystkie 3 wnioski widoczne na osi.
- **Tekst**: na wierzchu tylko tytuł wniosku, liczba, porównanie, gracze, rundy. `pod_i` tylko po otwarciu (i). Zero zdań objaśniających, legenda max 1 linia.
- **Czytelność**: żaden tekst < 11 px (też po przeskalowaniu SVG), żadnego `--text-disabled` na treści, cele dotykowe na 360 px min. 44 px.
- **Limonka**: jedno znaczenie na ekran (akcja albo wygrana), nie kilka.
- **Rama**: ta sama wąska szyna 64 px z ikonami na 1280 px, na 360 px bez szyny.
- **Bez pustych dziur** i bez nachodzenia elementów. Cała scena w 1280 px ma się mieścić w ok. 900–1100 px wysokości.
- Interakcja działa naprawdę (mały skrypt): klik w (i)/znacznik otwiera szczegół, klik obok zamyka.

Zrzuty (Playwright, deviceScaleFactor 2, fullPage): `img/styl-<k>-1280.png` (szczegóły zamknięte), `img/styl-<k>-1280-otwarty.png`
(jeden szczegół otwarty, nic ważnego nie zasłonięte), `img/styl-<k>-360.png`.
