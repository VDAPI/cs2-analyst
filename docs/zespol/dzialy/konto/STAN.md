# Dział Konto: stan (2026-12-23)

Pięć polecanych wariantów z audytu jest w aplikacji: plan Drużyna i cennik (PR 76), lista meczów, wejście, ustawienia, panel admina.
Karty: runda `konto-R02` na stronie ocen, zrzuty w `R02/img/`. Krytyk: ustawienia 4,2, pozostałe 4,0.

## Do sprawdzenia przez właściciela
- Drużyny bez planu mają teraz 3 mecze, 1 rywala i 3 tablice. Swoje konto ustaw w panelu admina, Konta → plan Drużyna.
- Po aktualizacji uruchom ponownie workery, inaczej panel pokaże „Worker nie działa”.
- W Ustawieniach zrób kod zapasowy: to jedyna droga do nowego hasła, bo aplikacja nie wysyła maili.
- Nie testowane na żywo: Stripe, logowanie Steam i FACEIT, wersja angielska na ekranie.

## Następny krok
1. Oceny z kolekcji `oceny` (runda `konto-R02`) → poprawki.
2. Adres kontaktowy dla gracza bez kodu to `CONTACT_EMAIL` w `.env` właściciela (repo jest publiczne, więc nie w kodzie). Nowy kod wydajesz w panelu admina: Konta → ołówek → Zapomniane hasło (działa raz, 24 godziny, wysyłasz go tylko na adres konta). Krytyk: 4,6, karta w rundzie `konto-R03`.
   Możliwe wzmocnienie: hasło admina przed wydaniem kodu.
3. Drobiazg od krytyka: na `/admin/users` plan w stałej kolumnie na 1280 px.

## Zrzuty
Zrzuty robi się na lokalnej kopii z przykładowymi danymi; wzorce E2E: `scripts/e2e-snapshots.sh --update-snapshots=all`.
