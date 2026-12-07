# Wspólny cache peak ELO (Cloudflare Worker + KV)

**Wdrożony 07.12.2026:** https://cs2a-peak-cache.cs2a-peak-cache.workers.dev (konto Cloudflare właściciela, KV `f7d1380da87a48bb935b6c1f2df642a0`). Aktualizacja po zmianie kodu: `npx wrangler login`, potem `npx wrangler deploy` w tym folderze. Poniższe kroki są do postawienia własnej kopii od zera.

Mały serwer, który **przechowuje i rozdaje** peak ELO z zakończonych sezonów CS2. Sam nigdy nie pyta FACEIT. Rozszerzenia (CS2 Analyst i FACEIT Peak Elo kolegi) najpierw pytają Workera. Graczy, których tam nie ma, pobierają z FACEIT same (z Twojej przeglądarki, jak dotąd) i odsyłają wynik do Workera. Dzięki temu limit FACEIT (5 zapytań na 30 s) wydajemy tylko raz na gracza dla wszystkich użytkowników.

- Zapisuje tylko **zakończone sezony** (nie zmieniają się, więc trzymamy je na stałe). Bieżący sezon rozszerzenia biorą od razu z szybkiej historii meczów FACEIT, więc nie trzeba go przechowywać.
- **Ochrona przed fałszywymi peakami:** dane muszą być wiarygodne (liczby w zakresie, koniec ≤ peak), a do odczytu trafiają dopiero, gdy **dwie różne osoby** (różne IP) wyślą dokładnie to samo. Wcześniej czekają jako kandydat (maks. 3 na gracza, 30 dni).
- **Limity:** 10 zapisów i 120 odczytów na minutę na nadawcę. IP nie jest zapisywane, tylko jego skrót z solą.
- Wołać mogą tylko strony `https://www.faceit.com` (CORS).
- **Darmowy plan Cloudflare wystarcza:** 100 000 zapytań na dzień, KV 100 000 odczytów i 1 000 zapisów na dzień.

## Wdrożenie krok po kroku

Potrzebujesz konta Cloudflare (darmowe: <https://dash.cloudflare.com/sign-up>) i Node.js (jest już, jeśli uruchamiasz aplikację).

1. W terminalu przejdź do tego folderu:
   ```bash
   cd cloudflare/peak-cache
   ```
2. Zaloguj się do Cloudflare (otworzy się przeglądarka, kliknij „Allow”):
   ```bash
   npx wrangler login
   ```
3. Utwórz bazę KV:
   ```bash
   npx wrangler kv namespace create PEAKS
   ```
   Wrangler wypisze `id = "…"`. Skopiuj ten identyfikator do `wrangler.toml` w polu `id` (teraz jest tam id przestrzeni projektu).
4. Ustaw sól do skrótów IP (wpisz dowolny długi, losowy tekst i nikomu go nie podawaj):
   ```bash
   npx wrangler secret put SALT
   ```
5. Wdróż:
   ```bash
   npx wrangler deploy
   ```
   Na końcu zobaczysz adres, np. `https://cs2a-peak-cache.<twoja-nazwa>.workers.dev`. Sprawdź go w przeglądarce: `…/health` powinno zwrócić `{"ok":true}`.
6. Wpisz ten adres w rozszerzeniach:
   - **CS2 Analyst:** kliknij ikonę rozszerzenia, pole „Wspólny cache peak ELO”, „Zapisz”.
   - **FACEIT Peak Elo (kolegi):** w `content.js` na górze ustaw `SHARED_CACHE_URL = 'https://…workers.dev'` i przeładuj rozszerzenie.

Bez adresu oba rozszerzenia działają jak wcześniej, tylko bez wspólnego cache.

## Zmiany i podgląd

- Po zmianie kodu: `npx wrangler deploy`.
- Logi na żywo: `npx wrangler tail`.
- Podgląd danych: Cloudflare → Storage & Databases → KV → PEAKS (`p:<id gracza>` to potwierdzone, `c:<id>` to kandydaci).

## API

- `GET /v1/peaks?ids=<id>,<id>` (maks. 10) zwraca `{ players: { <id>: { upTo, seasons: { "8": { peak, end, matches } }, ts } } }`. `upTo` to ostatni zakończony sezon w chwili zapisu.
- `POST /v1/peaks` z `{ playerId, active, seasons: { "8": { peak, end, matches } } }` (`active` = numer trwającego sezonu) zwraca `{ status }`: `known` (już było), `pending` (czeka na drugą osobę), `confirmed` (zapisane) albo `full` (za dużo różnych wersji).
