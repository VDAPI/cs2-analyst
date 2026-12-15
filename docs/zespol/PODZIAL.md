# Podział na działy (zatwierdzony przez właściciela 2026-12-15)

Cel produktu: narzędzie na subskrypcję **głównie dla drużyn** (analiza gry, wspólne oglądanie dem 2D), też dla
pojedynczych graczy. Mniej, ale porządnie. Każdy dział = jeden wątek-kierownik. Pliki działu zmienia tylko ten dział;
pliki wspólne (lista w `docs/ZESPOL.md` §6) tylko agent techniczny.

| # | Dział (id) | Cel w jednym zdaniu | Główne pliki |
|---|---|---|---|
| 1 | **Styl i UI** (`ui`) | Jeden spójny, cichy wygląd: mało tekstu, szczegóły pod (i), nawigacja bez zbędnych ekranów, mobile 360 px. Najpierw przewodnik stylu. | `src/components/ui/`, `src/components/layout/`, `src/components/landing/`, `src/styles/`, `DESIGN.md` |
| 2 | **Analiza drużyny** (`druzyna`) | Główny produkt: drużyna widzi swoje rundy, ustawienia, utility i błędy zespołu na jednym ekranie; foldery, rywale, anti-strat, tablica taktyk. | `src/lib/team/`, `src/app/(dashboard)/{team,team-analysis}/`, `src/app/(dashboard)/matches/[matchId]/team/`, `src/components/{team,team-analysis}/` |
| 3 | **Replay 2D** (`replay`) | Płynne demo 2D do wspólnego oglądania: kontrolki, rysowanie, notatki, linki do momentu, klipy. | `src/components/replay/`, `src/lib/canvas/`, `src/lib/replay/`, `src/stores/`, `src/app/(dashboard)/replay/`, `src/app/(dashboard)/clips/`, `src/lib/clips/` |
| 4 | **Mapy** (`mapy`) | Heatmapy, granaty, lineupy, callouty i strefy: jedna rodzina ekranów map. | `src/components/maps/`, `src/app/(dashboard)/{heatmaps,grenades,lineups,callouts}/`, `src/lib/analysis/{places,sites,lineups}.ts`, `public/maps/` |
| 5 | **Raport gracza** (`raport`) | Raport meczu: 3 najważniejsze rzeczy na wierzchu, reszta pod (i); każdy błąd = moment, klip, jedna rada, porównanie z pro. | `src/app/(dashboard)/report/`, `src/lib/findings/`, `src/components/match/`, `src/app/(dashboard)/{mechanics,economy,compare,players}/` |
| 6 | **Silnik analizy** (`analiza`) | Trafność detektorów (mechanika, aim, utility, taktyka, role): mniej fałszywych błędów, ocena wg tego, co gracz mógł wiedzieć. | `src/lib/analysis/` (bez plików działu 4), `src/lib/roles/`, `src/lib/norms/` |
| 7 | **ML i szansa wygranej** (`ml`) | Model, który naprawdę coś wie: dane pro CS2, kalibracja, uczciwe koszty błędów, „co zrobiłby pro”. | `ml/`, `src/lib/winprob/`, `src/app/(dashboard)/admin/ml/`, `scripts/esta-*` |
| 8 | **Parser i wydajność** (`parser`) | Szybka, pewna analiza dema: parser, zapis, kolejka, czas i pamięć. | `src/lib/parsers/`, `src/lib/replay/round-ticks.ts`, `workers/`, `scripts/bench-*`, `src/lib/storage/` |
| 9 | **Trener i rozwój** (`trener`) | Plan treningu, AI coach, postępy, cele, wyzwania, znajomi: krótko i konkretnie, bez lania wody. | `src/lib/{coach,training,progress,friends}/`, `src/app/(dashboard)/{coach,training,progress,friends,pro,play-like-pro}/` |
| 10 | **Konto, płatności, wejście** (`konto`) | Rejestracja, onboarding, cennik i subskrypcja (Pro / Team), upload i biblioteka, limity, admin. | `src/lib/{billing,account,admin,onboarding,security}/`, `src/app/(dashboard)/{billing,settings,library,queue,admin}/`, `src/app/{pricing,upload,demo}/`, `src/lib/limits.ts` |
| 11 | **Integracje** (`integracje`) | FACEIT, Steam/Premier, Discord, scouting rywali z FACEIT. | `src/lib/{faceit,steam,discord,scouting}/`, `src/app/(dashboard)/{faceit,premier,scouting}/`, `src/app/api/faceit/`, `workers/*faceit*` |

Poza podziałem: rozszerzenie „Peak for FACEIT” (`extension/`, `cloudflare/`) ma już własne wątki i zostaje jak jest.

## Kolejność (propozycja)
1. Runda 0 (kalibracja) + przewodnik stylu (dział 1) — razem, jedna strona ocen.
2. Audyty bez zmian w kodzie: 2 Drużyna, 3 Replay, 5 Raport, 7 ML (najważniejsze dla subskrypcji drużyn).
3. Potem 4, 6, 8, 9, 10, 11. Max kilka wątków naraz, wg kredytów.

## Funkcjonalności (właściciel 2026-12-15: „każdy subagent jedna funkcjonalność, wszystko perfekcyjnie”)

Działów jest 11 (właściciel potem: „nie trzeba dzielić drobniej”). Lista niżej to punkt startu dla kierownika: każda funkcja dostaje własnych specjalistów, każdy od jednej rzeczy; kierownik dzieli ją dalej wg potrzeby.

1. **Styl i UI**: `ui.styl` przewodnik stylu (3 kierunki) · `ui.kit` komponenty UI · `ui.nawigacja` sidebar/drawer/bottom nav, mniej ekranów · `ui.landing` strona główna · `ui.mobile` 360 px na wszystkich ekranach · `ui.teksty` cięcie tekstu na wszystkich ekranach (z działami) · `ui.puste` stany puste, ładowanie, błędy
2. **Analiza drużyny**: `druzyna.panel` panel drużyny i statystyki · `druzyna.mecz` analiza meczu drużyny (rundy, Split/Exec, ekonomia) · `druzyna.ustawienia` ustawienia CT i pozycje graczy · `druzyna.utility` utility drużyny (skąd → dokąd, kto) · `druzyna.foldery` foldery, podfoldery, paginacja, upload drużynowy · `druzyna.sklad` skład, role, zaproszenia, miejsca w planie Team · `druzyna.rywale` rywale i anti-strat · `druzyna.tablica` tablica taktyk · `druzyna.katy` kill/death na kątach per gracz
3. **Replay 2D**: `replay.odtwarzacz` płynność i kontrolki · `replay.wyglad` gracze, granaty, śmierci na radarze · `replay.os` oś rundy i znaczniki · `replay.rysowanie` rysowanie i notatki · `replay.wspolne` wspólne oglądanie drużyną i linki do momentu · `replay.klipy` klipy i eksport MP4/GIF · `replay.highlighty` highlighty
4. **Mapy**: `mapy.heatmapy` · `mapy.granaty` · `mapy.lineupy` baza lineupów i trener · `mapy.callouty` callouty i strefy (edycja) · `mapy.radary` radary i poziomy map
5. **Raport gracza**: `raport.gora` top 3 i podsumowanie · `raport.bledy` karty błędów (moment, klip, rada, pro) · `raport.mechanika` ekran mechaniki/aim · `raport.ekonomia` · `raport.tablica` tabela wyników i rundy · `raport.porownanie` compare graczy · `raport.gracz` profil gracza
6. **Silnik analizy**: `analiza.mechanika` ruch, counter-strafe · `analiza.aim` aim i pojedynki · `analiza.utility` granaty · `analiza.taktyka` trade, rotacje, clutch, ekonomia · `analiza.role` role i pozycje · `analiza.normy` normy pro/rang · `analiza.trafnosc` zestaw testowy prawdziwych dem (fałszywe błędy)
7. **ML**: `ml.dane` dane pro CS2 i import · `ml.model` trening i kalibracja · `ml.koszt` koszt błędu (pp) · `ml.pro` „co zrobiłby pro” · `ml.wykres` wykres szansy wygranej rundy
8. **Parser i wydajność**: `parser.poprawnosc` zgodność danych z grą · `parser.szybkosc` czas i pamięć analizy · `parser.kolejka` kolejka, status, ponowienia · `parser.dane` przechowywanie i usuwanie dem
9. **Trener i rozwój**: `trener.ai` AI coach (krótko, bez lania wody) · `trener.plan` plan i trening dnia · `trener.postep` postępy i cele · `trener.pro` „Graj jak pro” i /pro · `trener.znajomi` znajomi, ranking, wyzwania · `trener.profil` profil publiczny i udostępnianie
10. **Konto, płatności, wejście**: `konto.rejestracja` rejestracja i logowanie · `konto.onboarding` pierwsze kroki i /demo · `konto.upload` upload i biblioteka · `konto.cennik` cennik i plany (Pro/Team) · `konto.platnosci` Stripe i rozliczenia · `konto.ustawienia` ustawienia i prywatność · `konto.admin` panel admina · `konto.powiadomienia` powiadomienia i PWA
11. **Integracje**: `integracje.faceit` FACEIT (konto, historia, pobieranie) · `integracje.steam` Steam/Premier · `integracje.discord` bot Discord · `integracje.scouting` scouting rywali z FACEIT
