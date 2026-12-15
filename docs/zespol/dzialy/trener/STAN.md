# Dział Trener i rozwój (`trener`): stan

Wątek „Dział Trener: porady i trening”, otwarty 2026-12-15 18:53 PL, kilka minut przed twardym końcem 19:00.
Zrobione: tylko ta karta startowa. Bez zmian w kodzie, bez kart na stronie ocen.

## Specjaliści (po jednym na funkcję) + krytyk (średnia ≥ 4/5)
| Funkcja | Pliki | Linie |
|---|---|---|
| `trener.ai` AI coach, krótko, bez lania wody | `src/lib/coach/`, `(dashboard)/coach` | 1794 + 151 |
| `trener.plan` plan i trening dnia | `src/lib/training/`, `(dashboard)/training` | 558 + 296 |
| `trener.postep` postępy i cele | `src/lib/progress/`, `(dashboard)/progress` | 1042 + 335 |
| `trener.pro` „Graj jak pro” i /pro | `(dashboard)/{pro,play-like-pro}` | 241 + 419 |
| `trener.znajomi` znajomi, ranking, wyzwania | `src/lib/friends/`, `(dashboard)/friends` | 424 + 337 |
| `trener.profil` profil publiczny i udostępnianie | `/u/[slug]`, `/s/[token]` | — |

## Następne kroki (gdy właściciel wznowi)
1. Audyt bez zmian w kodzie: zrzuty desktop + 360 px każdego ekranu, liczba słów na wierzchu, co powtarza raport.
2. Hipoteza do sprawdzenia: /coach, /training i /progress mają się złożyć w jeden ekran „Trening” (plan tygodnia + dziś + postęp), porada = 1 zdanie + cel liczbowy, reszta pod (i).
3. Karty A/B/C z rekomendacją na stronie ocen (89aabfcd…), po krytyku.
4. Pierwsze pytanie do właściciela: czy łączymy /coach + /training + /progress w jeden ekran.
