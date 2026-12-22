# druzyna.foldery: audyt (R01)
**Dziś są dwa systemy.** Rywal drużyny (`TeamRival`): lista SteamID; dema wpadają SAME z bibliotek wszystkich członków, gdy ≥3 z tych graczy grało razem (`load.ts:209`, `roster.ts:102`). Folder (`TeamFolder`): prywatny, dema tylko ręcznie.
**6 dem rywala dziś:** (1) trzeba wybrać „Analiza drużynowa” i folder PRZED wgraniem, (2) bez folderu dema lądują w „Bez folderu”; po analizie nikt nie ustawia `folderId` (workery go nie znają), (3) przenosisz każde osobno listą rozwijaną, (4) wybierasz skład. `detect.ts` tylko rysuje karty: poprawnie łączy 6/6 dem mimo zmiennika (sprawdzone uruchomieniem), ale pokazuje też 6 przeciwników rywala jako „wykryte drużyny”.
**Czy reszta widzi demo jednego członka?** Tylko gdy skład pasuje do zapisanego rywala albo do nas (`load.ts:543`). Foldery i nierozpoznane dema widzi wyłącznie wgrywający (`view.tsx:56`), a „Z wgranego dema” pokazuje tylko własne 20 (`rivals/page.tsx:37`), choć API przyjmuje dema całej drużyny.
## Błędy
1. **„Zapisz jako folder drużyny” otwiera pusty folder:** zapisuje skład, dema zostają poza folderem (`folder-tools.tsx:266`), a folder liczy tylko dema w sobie (`view.tsx:53,74`). Znika analiza, zamiast nicków są SteamID (`view.tsx:177`).
2. **Data meczu = chwila analizy** (`demo-parser.ts:78`, zapis `persist-demo.ts:103`). „Ostatni mecz” i „najnowsze 15 dem” to kolejność wgrywania; stare dema wgrane dziś wypierają nowsze.
3. **Licznik dem rywala jest z pamięci** (`rivals/page.tsx:63,76`): nowe demo nie zmienia liczby, dopóki ktoś nie otworzy rywala; nowy rywal ma „—”. Data obok to dzień dodania rywala, nie dema (`:79`).
4. **Stały skład rywala gubi dema po wymianie 3 graczy** (sprawdzone: 3 z 5 dem), a wykrywanie idzie za składem (5/5). W drugą stronę łączenie łańcuchowe może skleić dwie różne drużyny przez wspólnych graczy (`detect.ts:39–46`).
5. **Podwójne demo:** folder nie odsiewa tego samego meczu pod inną nazwą pliku (`load.ts:432`), rywal odsiewa (`:184`). Można też dodać dwa razy tego samego rywala (`api/teams/[teamId]/rivals/route.ts`, brak sprawdzenia).
6. Paginacja gubi wybraną mapę (`view.tsx:253`), a stronicowanie jest po wczytaniu wszystkich dem z graczami (`:55–66`). `/team-analysis/team` bez parametru = białe 404 po angielsku (`team/page.tsx:43`, w aplikacji nie ma `not-found.tsx`).
7. Przeniesienie folderu nie liczy jego podfolderów (`api/team-folders/[id]/route.ts:39`): 10 poziomów przechodzi mimo limitu 6, a najgłębsze znikają z list (sprawdzone: 7 z 10).
## Scalenie
Rywal należy do drużyny, wykrywa dema po składzie; pinezka `rywal ↔ demo` (dodaj/wyklucz) tylko dla wyjątków. Folder = grupa rywali (liga/LAN), z podfolderami. Folder ze składem → rywal w folderze nadrzędnym; bez składu → grupa, jego dema zostają we „Wszystkie dema”. Jedno demo może liczyć się u dwóch rywali.
Reguła: ≥3 znane osoby = samo; 2 = pytanie z podpowiedzią (po „Przypisz” nowi gracze dochodzą do składu, max 10); 0–1 = „Nowa drużyna”, dema z tym samym składem w jednym wierszu. Nasz skład pomijamy. Rywala z paczki wskazuje skład powtarzający się w ≥2 demach.
## Wyciąć / schować
Pytanie o folder przy wgrywaniu, „Wykryte drużyny” (zastępuje kolejka), opisy pod nagłówkami, trzy zakładki dodawania rywala; SteamID, edycja i usuwanie folderu → „⋯”.
## Brakuje w danych
Data i nazwa drużyny: przy demach FACEIT (nazwa pliku = id meczu) do pobrania z pokoju, dla TEAM dziś pomijane (`api/uploads/route.ts:135`); inne dema: data wgrania, nazwa z ręki. Folder nie ma `teamId`, rywal nie ma `folderId`, brak tabeli pinezek. Postęp analizy jest (`DemoUpload.progress`).
## Zakres
**Duże:** schemat + migracja folderów + ekran. Najpierw małe i osobno: błędy 1, 3, 5, 6, 7. Średnie: 2 (FACEIT), 4.
