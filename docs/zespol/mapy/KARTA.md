# Dział: Mapy (`mapy`)

Wątek (kierownik): „Dział Mapy: callouty i strefy” · start 2026-12-15 · stan: faza 0 (audyt), nic nie zbudowane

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

## Specjaliści (po jednej funkcji) i krytyk
| Id | Rola | Zakres audytu (faza 0, bez zmian w kodzie) | Stan |
|---|---|---|---|
| `mapy.callouty` | specjalista | edycja calloutów i stref na /callouts: wygoda rysowania, mobile 360 px, override drużyny | do startu |
| `mapy.radary` | specjalista | radary i poziomy map, ostrość, zgodność współrzędnych, pula map | do startu |
| `mapy.heatmapy` | specjalista | /heatmaps: czytelność, filtry (strona, runda, gracz), wydajność canvas | do startu |
| `mapy.granaty` | specjalista | /grenades: co pokazujemy, skąd→dokąd, ile tekstu | do startu |
| `mapy.lineupy` | specjalista | /lineups: baza lineupów (≥3 rzuty w ≥2 meczach), trener, .cfg | do startu |
| `mapy.krytyk` | krytyk | każda wersja wg rubryki ZESPOL.md §5, średnia ≥ 4/5 przed stroną ocen | do startu |

Wynik każdego audytu = karta na stronie ocen (zrzut, 2–3 zdania, warianty A/B/C z rekomendacją).

## Stan na 2026-12-15 19:00 PL
Wątek otwarty o 18:53 PL, 7 minut do twardego końca: zrobiona tylko ta karta i plan specjalistów.
Audyty, zrzuty i karty na stronie ocen: **następna sesja**, gdy właściciel wznowi pracę (nic nie startuje samo).
Kolejność przy wznowieniu: `mapy.callouty` + `mapy.radary` (zaczęte przez właściciela) → `mapy.heatmapy` → `mapy.granaty` → `mapy.lineupy`.
