# Dział: Mapy (`mapy`)

Wątek (kierownik): „Dział Mapy: callouty i strefy” · start 2026-12-15 · stan: R02 zbudowana i na main, właściciel testuje

## Cel
Jedna spójna rodzina ekranów map (heatmapy, granaty, lineupy, callouty i strefy, radary), z której drużyna
w minutę odczyta: gdzie stoimy, gdzie giniemy, jakie granaty działają. Mało tekstu, mapa na wierzchu.

## Twarde zasady działu
- **Strefy i nazwy calloutów narysowane przez właściciela to globalne domyślne. Nie zmieniamy ich.**
  (Drużyna może je nadpisać tylko u siebie: override ownera/coacha drużyny.)
- Właściciel (2026-12-23): budujemy polecane warianty bez czekania na oceny, poprawki po jego testach.

## Pliki działu (z PODZIAL.md)
- `src/components/maps/` (callout-map, heatmap-explorer, heatmap-overlay, map-viewport, use-canvas)
- `src/app/(dashboard)/{heatmaps,grenades,lineups,callouts}/`
- `src/lib/analysis/{places,sites,lineups}.ts` (95 + 116 + 192 linii)
- `public/maps/` (28 plików: radary PNG/WebP, miniatury, poziomy Nuke/Vertigo/Train)

## R02: co działa w aplikacji (2026-12-23)
| Rzecz | Gdzie | Zostało |
|---|---|---|
| Jeden radar, poziomy Nuke i Vertigo obok siebie | wszystkie mapy | Train: wspólny obrys pięter |
| Pędzel, gumka, rogi, 273 propozycje stref (267 nazw), „Cofnij” po przyjęciu | /callouts | liczby ustawień CT i „Do poprawy” z makiety C |
| Granaty: cele, „Bez efektu”, powtórki, „Zobacz” do lineupu | /grenades/[mecz] | |
| Heatmapy: rejony i strefy, skąd giniemy | /heatmaps/[mecz], /heatmaps/map/[mapa] | |
| Lineupy: z meczu do zestawu drużyny | /lineups | widok „Cel na mapie”, zestaw w planie treningu |

Nazwy stref do sprawdzenia przez właściciela w pierwszej kolejności: Ancient (Ninja, Nest/Red, Lamp Room), Cache (Tree, Boost, T Yard),
Mirage (E-Box, Firebox/Ninja, Vent, Side Alley, Back Alley), Inferno (Moto, Graveyard), Nuke (CT Red, Heaven/Hell), Dust 2 (Ninja, Elevator, Close), Anubis (Ninja, Ivy).
Jego strefy są tylko na głównym komputerze: przed zmianami w bazie stref `npm run zones:export` tam i commit.
Nuke sprawdzone na prawdziwym demie na każdym ekranie, oba poziomy (2026-12-23). Znany brak: Vertigo i Train na prawdziwym demie
(nie ma takiego dema), plik `.cfg` w grze, drużyna z prawdziwą historią meczów, płynność podpisów na prawdziwym telefonie.

### Oceny krytyka (za każdym razem nowy, niezależny; próg 4,0)
| Ekran | Kolejne oceny | Wynik |
|---|---|---|
| Radar | 3,6 · 4,4 | 4,4 (v5) |
| Granaty | 3,4 · 3,8 · 4,0 | 4,0 (v6; drobne poprawki v7 bez oceny) |
| Heatmapy | 3,4 · 3,6 · 3,8 · 4,0 | 4,0 (v6; drobne poprawki v7 bez oceny) |
| Lineupy | 3,4 · 3,8 · 3,6 · 4,0 | 4,0 (v6; drobne poprawki v7 bez oceny) |
| Pozycje na mapach | 3,4 · 3,2 · 3,4 · 3,8 · 3,8 · 4,0 | 4,0 (v8; dwie poprawki po ocenie bez oceny) |

Naprawione przy okazji: strefy o tej samej nazwie na dwóch poziomach Nuke nadpisywały sobie wejścia T i pozycję CT
(`map-lanes.ts`, klucz = nazwa + poziom; raporty rywali przeliczą się same, `ANTISTRAT_VERSION` 13). Nuke ma domyślną tabelę wejść.

## Historia: R01 (makiety)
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

## Błędy z audytu R01 (naprawione w R02 i przez działy Parser, Analiza)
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
