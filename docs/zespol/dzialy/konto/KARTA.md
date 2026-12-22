# Dział: Konto, płatności, wejście (`konto`)

Wątek (kierownik): „Dział Konto: logowanie i subskrypcja” · wznowiony 2026-12-22 · stan: audyt gotowy, czeka na oceny właściciela (R00)

## Cel
Drużyna wchodzi, wgrywa demo i kupuje jeden plan dla całego składu bez czytania instrukcji. Konto, ustawienia i płatności nie przeszkadzają.

## Stan obecny (audyt 2026-12-22, zmierzone na lokalnej kopii main)
| Ekran | Słów | Wysokość 1280 / 360 px | Co jest słabe |
|---|---|---|---|
| `/settings` | 380 | 2915 / 4049 px | 11 kart jedna pod drugą; „Plan i limity” powtarza `/billing`; surowe komunikaty dla admina (DISCORD_BOT_TOKEN) widzi gracz; przy Steam jest logo Facebooka (`settings-content.tsx:480`) |
| `/billing` | 187 | 1352 / 2410 px | pełny cennik powtórzony z `/pricing`; karta „Twój plan” pusta; plan pokazany 3 razy |
| `/pricing` | 252 | 1303 / 2479 px | plany różnią się prawie tylko limitami; wyróżniony Pro, a produkt jest dla drużyn |
| `/library`, `/queue`, `/matches` | 98 / 48 / – | – | trzy listy tych samych meczów w menu |
| `/upload` | 64 | 800 / 797 px | dobry; w opisach trybów za dużo tekstu |
| `/login`, `/register` | – | – | brak „Nie pamiętam hasła”; aplikacja nie wysyła żadnych e-maili; Steam widać tylko z włączonym kluczem |
| `/admin` | 165 | 1373 / 1963 px | zera i duża pusta karta wykresu; brak przychodów i subskrypcji |

**Najważniejsze:** plan nie blokuje żadnej funkcji. Panel drużyny, anti-strat i tablica działają na darmowym koncie
(żaden plik w `src/lib/team/`, `/api/teams`, `/api/team-folders` nie sprawdza planu), a cennik wymienia je tylko przy planie Drużyna.
Plan Drużyna daje dziś: brak limitu analiz właścicielowi, 200 zachowanych dem i limity Pro (100 analiz) dla 4 kolejnych członków.
Drużyna może mieć 10 członków (`MAX_MEMBERS`), a miejsc jest 5 (`TEAM_SEATS`), przydzielanych po dacie dołączenia, bez wyboru.

## Budżet
Ustawienia: jeden ekran telefonu na sekcję; tekst na wierzchu ≤ 1 linia na blok. Bez nowych bibliotek.

## Rzeczy (runda R00: tylko makiety)
| Id | Makieta | Pliki przyszłego kodu | Stan |
|---|---|---|---|
| `konto.cennik` | cennik i zawartość planu Drużyna, `/billing` | `src/app/pricing/`, `(dashboard)/billing/`, `src/lib/billing/` | R00 |
| `konto.ustawienia` | `/settings` | `(dashboard)/settings/` | R00 |
| `konto.upload` | upload + jedna lista meczów | `src/app/upload/`, `(dashboard)/{library,queue}/` | R00 |
| `konto.rejestracja` (pliki `wejscie-*`) | logowanie, rejestracja, odzyskanie hasła, pierwsze kroki | `src/app/{login,register,welcome}/`, `src/components/auth/` | R00 |
| `konto.admin` | panel admina | `(dashboard)/admin/`, `src/lib/admin/` | R00 |
