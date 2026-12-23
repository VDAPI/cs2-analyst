# WPISY: raport.mechanika (R01, v1)

- **E2E:** wzorce `mechanika` (1280 i 360) w `e2e/screens/__screenshots__` do odświeżenia, ekran jest nowy. Specyfikacja bez zmian.
- **Wybór gracza:** `src/app/(dashboard)/mechanics/[matchId]/player-picker.tsx` ma ten sam wygląd co menu gracza w makiecie raportu.
  Po scaleniu zostawić jeden komponent (np. `src/components/match/player-picker.tsx`) dla raportu i mechaniki.
- **Raport (`raport.gora`):** adres `?s=<klucz>` musi otwierać też sytuacje bez kosztu (`buildSituations().all`), bo lista „Bez kosztu” tam prowadzi.
- **CLAUDE.md**, akapit „Mechanics stats”: dopisać „Ekran `/mechanics` układa `src/lib/findings/mechanics-view.ts` (czyste): wiersz znika sam,
  gdy `playerMetrics` przestaje zwracać miarę; nowa miara pokazuje się w „Innych miarach” z etykietą z analizy, dopóki nie dostanie tekstu w `raport.mechanika.metric`”.
