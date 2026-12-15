# Dział Integracje: stan (2026-12-15, 19:00 PL)

Wątek „Dział Integracje: FACEIT, Steam, Discord” otwarty 18:54 PL, tuż przed twardym końcem 19:00.
Zrobione tylko: inwentarz plików. Audytu, zrzutów ani kart na stronie ocen jeszcze nie ma. Kod bez zmian.

Poza działem: rozszerzenie „Peak for FACEIT” (`extension/`, `cloudflare/`) ma własne wątki.

## Specjaliści (plan, każdy jedna rzecz) + krytyk (średnia ≥ 4/5)
| Specjalista | Zakres | Pliki (stan main) |
|---|---|---|
| `integracje.faceit` | konto FACEIT (OAuth), historia, wybór meczów, pobieranie | `src/lib/faceit` 7 pl. / 823 l., `src/app/api/faceit` 7 / 634, `(dashboard)/faceit` 1 / 90, `workers/faceit-demo-download.worker.ts` |
| `integracje.steam` | Steam/Premier: kody udostępniania, synchronizacja, pobieranie z Valve | `src/lib/steam` 5 / 369, `(dashboard)/premier` 2 / 460 |
| `integracje.discord` | bot Discord, łączenie kont, powiadomienia | `src/lib/discord` 9 / 1096, `workers/discord-bot.worker.ts` |
| `integracje.scouting` | scouting rywali z pokoju FACEIT, siła map, veto | `src/lib/scouting` 3 / 550, `(dashboard)/scouting` 2 / 618 |

## Następne kroki (po wznowieniu przez właściciela, nic nie startuje samo)
1. Audyt bez zmian w kodzie: zrzuty desktop + 360 px ekranów /faceit, /premier, /scouting, Ustawienia → Discord.
2. Dla każdej funkcji karta na stronie ocen (obraz, krótki opis, warianty A/B/C z rekomendacją), po krytyku.
3. Pierwsze pytanie do właściciela: czy scouting rywali przenieść do działu Drużyna (rywale/anti-strat), a /premier scalić z importem meczów, żeby było mniej ekranów.
