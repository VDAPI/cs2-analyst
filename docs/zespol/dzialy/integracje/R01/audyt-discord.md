# Audyt: integracje.discord (R01, faza 0, bez zmian w kodzie)

Zakres: `src/lib/discord/` (9 pl., 1096 l.), `workers/discord-bot.worker.ts` (69), `src/app/api/discord/` (4 trasy),
`(dashboard)/settings/discord-card.tsx` (223), `notifyDiscord`. Makieta: `makiety/makiety.html#discord-b`.

## Ustalenia
1. **Bot jest tylko dla gracza solo, a drużyny nie obsługuje wcale.** Komendy `/stats`, `/ostatni-mecz`, `/polacz`, `/rozlacz`
   czytają tylko mecze z biblioteki osoby, która je wpisała (`data.ts:77`, `:106`), i odpowiadają tylko jej (`EPHEMERAL`,
   `format.ts:161`, `:182`). `Team` nie ma żadnego pola Discorda (`schema.prisma`). Drużyna nie dostaje niczego na swój kanał.
2. **Webhook kanału jest przypisany do jednego gracza** (`User.discordWebhookUrl`). Gdy 5 członków drużyny wgra to samo demo,
   na kanał trafi 5 wiadomości. Na kanał idą też błędy analiz („Analiza nie powiodła się”, `discord/notify.ts:49`, `format.ts:225`),
   a to tylko szum na wspólnym kanale.
3. **Wynik w powiadomieniu jest z perspektywy stron, nie gracza:** `score: scoreCT:scoreT` (`notifications/notify.ts:44`,
   `api/discord/test/route.ts:26`). Kto przegrał 9:13, może zobaczyć „13:9”. Embed nie pokazuje też wygranej ani przegranej.
4. **Błędy:**
   - `data.ts:51`: po przekroczeniu limitu prób gracz dostaje „kod nieprawidłowy albo wygasł”, choć kod jest dobry.
   - `data.ts:59`: połączenie przenosi Discorda z innego konta bez żadnego komunikatu.
   - `format.ts:191`, `:166`: `formatDate` zawsze w pl-PL, także w odpowiedzi po angielsku.
   - `handler.ts:79`, worker `:50`: odpowiedź bez odroczenia (typ 5). `ownSteamId` przegląda 40 meczów z graczami
     (`data.ts:27`) przy każdej komendzie. Przy wolnej bazie albo zimnym starcie trasy HTTP 3 s mogą nie wystarczyć,
     a wtedy Discord pokaże „aplikacja nie odpowiada”.
   - „Rating HLTV” (`pl.ts` `discord.rating`) to nasz własny rating. Etykieta wprowadza w błąd.
5. **Bezpieczeństwo jest w porządku.** Podpis Ed25519 + okno 5 min (`signature.ts:29`). Kod przechowywany jako sha256,
   ważny 10 min, jednorazowy. Limity `discordLink` 10/10 min i `discordTest` 5/10 min. Webhook tylko na hostach Discorda,
   maskowany i nieeksportowany. `allowed_mentions: []`. Obsługa 429 z limitem prób. Brak luk.
6. **Za dużo tekstu (do usunięcia):** `discordSettings.description`, `codeHint`, `dmHint`, `webhookHint` (instrukcja w 4 krokach),
   `commands`, `codeExpires`. Do tego `botOff` pokazuje użytkownikowi nazwę zmiennej `DISCORD_BOT_TOKEN`. `discord.notLinked`
   ma 2 zdania instrukcji. Opisy komend są długie („Ostatni przeanalizowany mecz: wynik, statystyki, co poprawić i link do raportu”).
7. **Zbędne:** opcja `/stats mecze:1–50` (wystarczy stałe 10) i zakres dat w `statsDescription`. Nazwy są pomieszane:
   `/stats` po angielsku, reszta po polsku.

**Czego drużyna potrzebuje:** (1) po analizie meczu drużyny (≥ 3 graczy ze składu, `getMatchTeamReport` już jest) jednej
wiadomości na kanale drużyny z wynikiem z perspektywy drużyny, 2–3 liczbami i 3 błędami drużyny, z linkami Raport i Replay 2D
(członkowie mają dostęp przez `teamCanSeeMatch`); (2) jednej wiadomości na demo, nie na osobę; (3) braku błędów na kanale.
Przypomnienie o treningu i komenda o rywalu to kolejny krok, nie teraz (plan treningu jest dziś osobisty, nie drużynowy).

## Warianty
- **A: porządki (~60 linii, bez zmian w schemacie).** Poprawki z p. 3–4 (wynik z perspektywy gracza, komunikat o limicie,
  odroczona odpowiedź, locale daty, etykieta ratingu). Błędy analiz tylko w DM, nie na webhooku. Tekst w Ustawieniach skrócony
  do 1 linii, reszta pod (i). Nic nie znika. Drużyna dalej nic nie dostaje.
- **B: kanał drużyny (~250 linii + `Team.discordWebhookUrl`, `Team.discordLastDemoKey`)** — rekomendowany. A + właściciel
  lub trener drużyny wkleja webhook kanału raz. Po analizie meczu drużyny idzie jedna wiadomość na demo (makieta a) z przyciskami
  Raport i Replay 2D. Sekcja Ustawień ma 3 wiersze (makieta b). Osobisty webhook i opcja `mecze` trafiają pod „Więcej ▸”, nie znikają.
- **C: bot drużyny (~600+ linii).** B + bot dodany na serwer drużyny wybiera kanał bez wklejania webhooka, `/druzyna`
  (ostatni mecz drużyny), `/rywal` (anti-strat), cotygodniowe przypomnienie o treningu, mapowanie ról Discorda na skład.
  Osobisty webhook i `/stats` znikają (wymaga decyzji właściciela).

## Rekomendacja
**B.** Daje drużynie dokładnie to, czego jej brakuje (raport i replay 2D na wspólnym kanale, bez duplikatów i szumu),
i opiera się na kodzie, który już istnieje (`getMatchTeamReport`, `teamCanSeeMatch`, `executeWebhook`). Nie usuwa żadnej funkcji.
C dokłada komendy bez dowodu, że ktoś ich używa. Lepiej wrócić do niej po B, mając liczby użycia.

## Pytania do właściciela
1. Kanał drużyny ustawiamy w Ustawieniach → Discord (jak w makiecie) czy w `/team/<id>/settings`? Proponuję zespół (owner/trener).
2. Czy osobisty webhook kanału (`User.discordWebhookUrl`) zostaje pod „Więcej”, czy po B go wycinamy?

## Korekty po krytyku (v2, sprawdzone w kodzie)
- `/report/[matchId]` wpuszcza tylko osobę, która wgrała demo, więc link z kanału prowadzi do „Analiza drużyny” (`/matches/<id>/team`) i Replay 2D.
- Jedna wiadomość na demo: porównywać `demoKey` (`src/lib/team/load.ts`), nie `matchId` (każde wgranie ma inny), i zapisywać atomowo.
- Liczby: `buildTeamDashboard` dla jednego meczu zamiast cięższego `getMatchTeamReport`; lista błędów zawężona do gry zespołowej, granatów i ekonomii.
- Kanał ustawia się w ustawieniach drużyny. W C zostają też `/stats` i osobisty webhook. Szacunek B: ok. 300 linii.
