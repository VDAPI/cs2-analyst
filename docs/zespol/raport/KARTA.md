# Dział: Raport gracza (`raport`)

Wątek (kierownik): „Dział Raport: raport meczu gracza” · stan 2026-12-22: audyt R00 gotowy, 5 kart na stronie ocen (runda `raport-R00`), czekamy na decyzje właściciela. Kodu aplikacji nie zmieniano.

## Cel
Gracz w 10 sekund widzi 3 najważniejsze rzeczy do poprawy z meczu; każda = moment w rundzie, klip 2D, jedna rada. Reszta pod (i) albo w zakładkach.

## Audyt (prawdziwe demo Mirage 2:8, jeden gracz)
- `/report`: 1495 słów, ok. 9 ekranów na 1280 i 14 na 360. „Top 3” zaczyna się 3 ekrany niżej (telefon: ponad 4). Ta sama rada 3–4 razy (rola, trener, top 3, kategorie).
- 57 błędów w 10 rundach. Po poprawie danych i jednej złej śmierci (R5, kolega 2,8 s dalej) 45, czyli 10 kosztownych sytuacji, w tym 8 śmierci. Sytuacja = błędy jednego gracza w odstępie ≤ 5 s.
- Błędy danych:
  - trafienia M4A1-S/USP-S = 0 (`ShotEvent` ma `_silencer`, `DamageEvent` nie) → Analiza;
  - ekonomia czytana na `round_freeze_end`, przed końcem zakupów → Parser;
  - prędkość w `RoundTicks` 4× za duża (znalazł Parser, u nas też 4,00×) → Parser.
- Dwa zegary: `Finding.roundTime` zawiera 20 s freeze time, a teksty mają czas gry. **To nasz plik (`src/lib/findings/`), nasza poprawka.**
- Sprzeczności: ta sama metryka „dobrze” i „gorzej niż pro”; „Koszt błędów −102,6 pp” obok „Wpływ +0,5 pp”.
- `/mechanics` ok. 1200 słów i 4 ekrany; `/matches/<id>` nie mówi, kto wygrał, 8 równych przycisków, 11 kolumn; `/compare` te same statystyki 3 razy; profil 11 sekcji.

## Rzeczy
| Id | Wersja | Krytyk | Stan |
|---|---|---|---|
| `raport.audyt` (sytuacje zamiast błędów) | v1 | bez rubryki | na stronie, decyzja |
| `raport.gora` | v3 | 4,2 | na stronie, decyzja |
| `raport.tablica` | v3 | 4,0 | na stronie, decyzja |
| `raport.mechanika` | v3 | 4,0 | na stronie, decyzja |
| `raport.gracz` | v3 | 4,0 | na stronie, decyzja |
| `raport.ekonomia` | v3 | 3,8 | R01 |
| `raport.porownanie` | v3 | 3,8 | R01 |
| `raport.bledy` | v3 | 3,8 | zastąpione oknem klipu z góry raportu |

Oceny i uwagi: `R00/krytyk.md`. Makiety HTML: `R00/makiety/<rzecz>/a-v3.html`, dane: `R00/makiety/dane-v3.json`.

## Zależności
- **Analiza** proponuje ukryć 15 typów błędów (m.in. bieg, skok, retake solo, zły force, śmierć z kasą) i sama zrobi grupowanie w sytuacje w detektorach. Własnego grupowania nie budujemy. Po ich zmianach zostaje 11–12 błędów na gracza.
- **Trener** chce połączyć kartę „Trener AI” z top 3. U nas trener jest w zakładce; ustalić po decyzji właściciela.
- **Replay**: rozsuwanie podpisów na klipach 2D. W makiecie góry są rozsunięte ręcznie.
- **UI**: wybrany styl A/B/C nakładamy na te układy.

## Wznowienie
1. Odczytać oceny z bazy strony (runda `raport-R00`) i decyzje z czatu.
2. R01: ekonomia i porównanie według `R00/krytyk.md`.
3. Kod dopiero po akceptacji i po poprawkach danych (Parser, Analiza). Pierwszy krok: jeden zegar w `src/lib/findings/`.
