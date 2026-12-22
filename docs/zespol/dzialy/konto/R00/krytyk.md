# R00: oceny krytyka (średnie wg docs/ZESPOL.md §5)

## v1 (2026-12-22): nic nie przeszło progu
| Rzecz | A | B | C | Dalej |
|---|---|---|---|---|
| cennik | 3.6 | 3.4 | 3.0 | v2: A i C; B to praktycznie stan obecny (pokazujemy jako „Dziś”) |
| ustawienia | 3.6 | 3.8 | 2.8 odpada | v2: B (główny) i A |
| upload | 3.8 | 3.0 | 2.6 odpada | v2: A z folderami z B w zakładce „Drużynowe” |
| wejscie | 3.4 | 3.2 | 2.8 | v2: B (główny) i A |
| admin | 3.8 | 3.2 | 3.0 | v2: jeden, A z trzema kaflami z B |

## Poprawki do v2
### cennik
- A: usuń oba „wkrótce” (dopisek „razem na żywo” i kafel „Wspólne foldery”): 4 kafle narzędzi. Limit analiz: „właściciel bez limitu, reszta po 100”. Skład do 10 osób, miejsc 7: krótko, co z resztą. Liczby przy paskach w podglądach. Przy Pro zamiast „Drużyna jak w Darmowym”: „3 mecze drużyny, 1 rywal”.
- C: bez okresu próbnego („Wybierz Drużynę”). 100 analiz na miejsce albo jedna pula jako jedna liczba. Jedna kontrolka liczby miejsc, bez 10 kafli z „$3” i bez powtórzonego rachunku. „Drużyna dostaje” zamiast „Każde miejsce daje”. Pokaż, co z narzędzi drużynowych ma Darmowy i Pro.
### ustawienia
- B: profil publiczny z rozwinięciem (adres, Kopiuj, Otwórz), adres widoczny na 360. Discord domyślnie zwinięty, strzałki poprawne; stan rozwinięty jako osobny mały kadr pod ekranem. Usuń wiersz komend (zostaje (i)). Jeden „Wyślij test” w nagłówku grupy powiadomień dla urządzenia i Discorda. „Kanał drużyny” jako wiersz pod przełącznikiem Discorda (dziś wyłączenie Discorda wyłącza też kanał, src/lib/discord/notify.ts:31). Premier: „Ustaw ›”, nie „Włącz”.
- A: pokaż na 1280 otwarte Powiadomienia i Udostępnianie jako dodatkowe kadry, na 360 otwarte „Połączone konta” z powrotem. Zamiast „2 z 4” cztery małe logotypy (połączone w kolorze). Plan prowadzi prosto do /billing. Opisy pod (i).
### upload (tylko A)
- Dwa stany: „Moje” oraz otwarta zakładka „Drużynowe” z folderami (dla kapitana), „Do:” ustawia się samo z zakładki lub folderu. Oba stany jako dwa osobne obrazy (litery a i a2). 360 px: jeden przycisk 48 px zamiast wysokiej karty; „Do:” i „Zachowaj demo” w arkuszu po wyborze pliku. Statusy: Wysyłanie %, W kolejce (×), Analiza %, błąd + Ponów. Ace tylko z nickiem albo własny. Bez „38 meczów” w nagłówku. ⋮ ma 44 px. Zakładka FACEIT: zaznaczanie i pole na plik przy meczu (może być małym kadrem).
### wejscie
- B: bez kafla „Zaproszenie” (mały link „Mam kod zaproszenia”), bez „Link na e-mail · później”, bez paska odtwarzania. Pokaż, gdzie gracz dostaje kod zapasowy (raz, „Kopiuj”). Skład bez „/5”: 5 slotów + „Dodaj” dla rezerwowego i trenera. Pokaż logowanie z „Nie pamiętam hasła”. Krótszy formularz jak w A (nick w kroku 2). Dodaj „Zobacz przykładowy raport”.
- A: link zaproszenia składu po założeniu drużyny z „Kopiuj link”; bez podpisów kafli; w bloku zaproszenia przycisk „Załóż konto i dołącz”; zakładka „Zaloguj się” z „Nie pamiętam hasła”; droga bez e-maili.
### admin (A + kafle z B)
- Na górze 3 kafle (sprawy / subskrypcje / ustawione X/9) na 1280 i 360. Subskrypcje: Drużyna 4, Pro 7, Miesięcznie (i), Wpłaty w grudniu, Kończy się; „+2 w 30 dni” przy 11; znacznik „Stripe testowy”; „10 opłaconych + 1 zaległa”. Nieudane demo: nazwa pliku i powód, nie mapa. Zamiast „Powiadomienia push” pozycja „Webhook Stripe”. Ponów tylko dla możliwych. Dorysuj stan spokojny (0 spraw) jako osobny obraz (litera a2). Bez powtórzeń.

## v2–v4 (2026-12-22)
| Rzecz | Średnia | Werdykt |
|---|---|---|
| cennik A v2 | 4.0 | na stronę (poprawione po ocenie: skala pasków, limit tablic, osoby 8–10) |
| cennik C v2 | 3.6 | nie |
| ustawienia B v2 | 4.2 | na stronę |
| ustawienia A v2 | 3.8 | nie |
| upload A v2 | 4.0 | na stronę |
| admin A v2 / v3 (R01) | 3.8 / 4.2 | v3 na stronę |
| wejscie B v2 / A v2 | 3.4 / 3.8 | nie |
| wejscie v3 / v4 / v5 (R01) | 3.8 / 3.8 / 4.0 | v5 na stronę |

### Zanim powstanie kod
- upload: pusty stan, dotknięcie wiersza otwiera raport na telefonie, odświeżanie historii FACEIT, „Przenieś do folderu”, „Wykryte drużyny”, kolor wyniku drużyny; lista musi stronicować w zapytaniu; `getQueueItems` nie rozróżnia `kind`.
- upload (od działu Parser, kod obejrzany): „możesz zamknąć stronę” pojawia się po pierwszym z wielu plików (`upload-client.tsx`, `started`); .zst odrzucane bez podpowiedzi; anulowane demo z kolejki zużywa limit (`limits.ts`, liczone wszystko poza FAILED). Pliki spakowane i wysyłanie w częściach robi dział Parser.
- ustawienia: Discord niepołączony (kod 10 min), kanał zapisany z „Usuń”, (i) na dotyk, wyłącznik Discorda wycisza też kanał (`src/lib/discord/notify.ts:31`).
- admin: sygnał życia workera (dziś brak), „Ponów” tylko dla `retryable`, testowe płatności nieodróżnialne od prawdziwych w bazie.
- błędy w obecnym kodzie: link zaproszenia gubi się przy „Załóż konto” (`src/app/login/page.tsx:30`) i przy Steam (`steam-login.tsx`, stałe `/matches`); logo Facebooka przy Steam (`settings-content.tsx:480`).
- wejscie: bez „Wstecz” w pierwszym kroku (konto już istnieje); zgoda na regulamin przy „Dołącz”; licznik krótszy dla Steam (bez kodu); kod przed zaproszeniem składu; „Napisz do nas” wymaga adresu od właściciela; „Dołącz” pokazuje, na jakie konto; kody dla istniejących kont.
