# druzyna.ustawienia: audyt (bez zmian w kodzie)
**Dziś:** ta sama rzecz na 3 ekranach i w 2 liczeniach. Rywal: kafle + „A2·M1·B1” + lista miejsc. Folder i mecz: jedno zdanie w punktach + „Pozycje CT” + każda runda jako tekst. Nigdzie nie ma mapy, choć `RoundBreakdown.positions` ma x,y (`src/lib/team/antistrat.ts:940`).

**Błędy (1–3 potwierdzone uruchomieniem kodu na danych próbnych, 4–5 z czytania kodu; odległości w 3 z pozycji odczytanych z radaru)**
1. Ustawienie z 3–4 graczy liczone jak pełne: `antistrat.ts:804` wymaga tylko ≥ 3 żywych w 20 s, więc runda po wczesnej śmierci tworzy osobne ustawienie „A1·M1·B1” (widać na team-rywal). Licząc ostatnią pozycję przed śmiercią, zawsze mamy 5.
2. „Pozycja CT” i „Kotwica” gracza rywala mieszają mapy: jeden licznik na gracza (`antistrat.ts:530, 812, 877`). Kto zawsze stoi na A na Mirage i zawsze na B na Inferno, ma „Bombsite A 4/8” i nie jest kotwicą.
3. Dwie definicje strefy: rywal bierze promień 1100 j. od plantu (`antistrat.ts:41, 363`), folder tabelę pozycji (`map-lanes.ts:55`). Na Mirage Jungle (≈947) i dolny Con (≈1055) wpadają w „A”, więc zwykłe 2 A + Con wychodzi jako „stack A” (`antistrat.ts:1135`).
4. Pozycje poza tabelą znikają z nazwy ustawienia (`breakdown-text.ts:413-414`): „B 2 · Window 1 · A 1” to 4 graczy bez słowa o piątym.
5. Zły mianownik: `breakdown-text.ts:439` dzieli przez wszystkie rundy CT, także te, w których gracz nie żył albo nie grał; tabela rywala dzieli przez rundy gracza.

**Nazwy pozycji**
- Rywal pokazuje surowe nazwy gry („Bombsite B”, „Middle”, „B Apartments”, „T Ramp”): `page.tsx:123, 416` nie woła `shortPlace`, a `load.ts:381` nie wczytuje stref z /callouts. Folder ma „B”, „Window”, „B Apps”, „Rampa A”.
- Zapas „A site”/„B site”/„Mid” (`antistrat.ts:962`) nie jest w tabeli: „A site” stoi obok „A” (granaty na zrzucie folderu), a gracz tam liczy się jako wyjście z pozycji. Jest też „Rampa A” (miejsce) i „Rampa” (trasa).
- Naprawa: jedna funkcja nazw dla wszystkich ekranów drużyny (strefy drużyny → krótka nazwa → strefa A/B/mid).

**Wyciąć / schować:** „Pozycje CT” jako lista miejsc (100% na A nic nie mówi), kafel „Stacki”, wnioski „X prawie zawsze na…”, opis liczenia pod (i). Agresja CT → Pojedynki. Retake → Rundy. Utility CT → Utility.
**Brakuje w danych:** kierunek patrzenia i broń w ręku w chwili ustawienia (są w RoundTicks, nie w raporcie; „AWP” liczymy z zabójstw); tylko jeden moment (20 s, zegar 1:35), więc bez przesuwania czasu; x,y nie ma w starych zapisanych raportach; dokładne miejsce („Ticket”, „Van”) tylko, gdy ktoś narysuje strefę.
**Zmiany:** duże: nowy ekran CT (radar + lista + rundy) zamiast sekcji rywala i folderu. Średnie: `antistrat.ts` (5 graczy, liczniki per mapa, medoid zamiast mediany x i y osobno w `:1002`, `ANTISTRAT_VERSION` +1). Małe: `load.ts` (strefy + ich odcisk w `reportKey`), `map-lanes.ts` (aliasy), mianownik.
**Próg z makiety:** procent od 8 rund, niżej ułamek (2/5).
