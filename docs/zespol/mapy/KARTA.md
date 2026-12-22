# Dział: Mapy (`mapy`)

Wątek (kierownik): „Dział Mapy: callouty i strefy” · start 2026-12-15 · stan: R01 (faza 0) na stronie ocen, czekamy na oceny właściciela

## Cel
Jedna spójna rodzina ekranów map (heatmapy, granaty, lineupy, callouty i strefy, radary), z której drużyna
w minutę odczyta: gdzie stoimy, gdzie giniemy, jakie granaty działają. Mało tekstu, mapa na wierzchu.

## Twarde zasady działu
- **Strefy i nazwy calloutów narysowane przez właściciela to globalne domyślne. Nie zmieniamy ich.**
  (Drużyna może je nadpisać tylko u siebie: override ownera/coacha drużyny.)
- Żadnego kodu przed akceptacją właściciela. Pliki wspólne (`map-viewport.tsx`, `src/lib/canvas/`) tylko przez WPISY.md / dyrektor-tech.

## Pliki działu (z PODZIAL.md)
- `src/components/maps/` (callout-map, heatmap-explorer, heatmap-overlay, map-viewport, use-canvas)
- `src/app/(dashboard)/{heatmaps,grenades,lineups,callouts}/`
- `src/lib/analysis/{places,sites,lineups}.ts` (95 + 116 + 192 linii)
- `public/maps/` (28 plików: radary PNG/WebP, miniatury, poziomy Nuke/Vertigo/Train)

## Rzeczy (R01, makiety; kod aplikacji bez zmian)
| Id | Co proponujemy | Krytyk | Koszt | Stan |
|---|---|---|---|---|
| `mapy.radary` | jeden cichy styl radaru, poziomy Nuke/Vertigo/Train obok siebie | 4,2 | L (3 kroki) | na stronie ocen |
| `mapy.heatmapy` | bilans pojedynków w strefach + „skąd strzelał rywal” po kliknięciu | 4,2 / 4,0 | L | na stronie ocen |
| `mapy.granaty` | cele z werdyktem + filtr „Bez efektu” (kto, za ile) | 4,2 / 4,0 | L | na stronie ocen |
| `mapy.lineupy` | C „Z meczu do zestawu” | 4,0 | M/L (+ krok 0 L) | na stronie ocen |
| `mapy.callouty-mapa` | czytelny widok pozycji i ustawień CT | 4,0 | M | na stronie ocen |
| `mapy.callouty-edytor` | przeciąganie rogów, magnes, lupa na telefonie | 4,0 | L | na stronie ocen |

Nie przeszły progu, nie pokazane: callouty B, radary B i C, heatmapy C (nakłada się na `druzyna.ustawienia`), granaty B (razem z działem Replay),
lineupy A 3,8 i B 3,8 (wrócą po kroku 0). Szczegóły: `R01/audyt-*.md`, `R01/KRYTYK-v1.md`, `R01/KRYTYK-v2.md`, makiety `R01/makiety/`.

## Kolejność budowy po ocenach
1. Błędy niżej. 2. Radary, krok „styl” (korzystają z niego wszystkie ekrany). 3. Callouty: mapa, potem edytor
(przed tym `npm run zones:export` na PC właściciela: jego stref nie ma w repo). 4. Granaty. 5. Heatmapy. 6. Lineupy.

## Błędy znalezione w audycie (działają dziś źle, niezależnie od wyglądu)
| Błąd | Gdzie | Dział |
|---|---|---|
| „Skąd” granatu = pozycja gracza przy wybuchu, nie rzucie; 44 ze 147 rzutów mają zły callout | `demo-parser.ts:619`, używa tego też replay i anti-strat | Parser + Replay + Drużyna |
| Smoke „działa” w 40/40 przypadkach, HE działa od 1 HP | `utility.ts` (analyzeSmoke, ok. 716) | Analiza |
| Kolega z drużyny dostaje 404 na heatmapie i granatach meczu, choć replay go wpuszcza | `heatmaps/[matchId]/page.tsx:16`, `grenades/[matchId]/page.tsx:20` | Mapy |
| Dół Nuke/Vertigo/Train rysowany na górnym radarze (replay, heatmapy, granaty, klipy, tablica) | z kodu, brak dema Nuke do testu | Mapy + Replay |
| /callouts na 360 px ucięte i nie da się przewinąć palcem na mapie | `callout-map.tsx` | Mapy |
| Klik wybiera nie tę strefę, gdy mniejsza leży w większej | `callout-map.tsx` hitAt | Mapy |
| Nazwy cyrylicą dostają ten sam pusty klucz | `team/map-lanes.ts:24` | Mapy + Drużyna |
| Znacznik „Opanowany” znika (klucz lineupu = średnia grupy); `setpos` stawia w punkcie puszczenia, nie startu | `lineups.ts:132`, `utility.ts` | Mapy + Analiza |
| Baza lineupów pokazuje nicki z meczów innych użytkowników | `persist-utility.ts:171` | Mapy (prywatność) |
