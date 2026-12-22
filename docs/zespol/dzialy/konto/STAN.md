# Dział Konto: stan (2026-12-22)

Audyt (faza 0) gotowy, bez zmian w `src/`. 5 kart na stronie ocen, runda `konto-R00`: cennik, mecze i wgrywanie, wejście, ustawienia, panel admina.
- Ustalenia audytu i liczby: `KARTA.md`. Oceny krytyka i lista „zanim powstanie kod”: `R00/krytyk.md`.
- Makiety: `R00/makiety/`, wersje v3+ (wejście, admin) w `R01/makiety/`; zrzuty w `img/` obok.
- Makiety odwołują się do czcionek z `.next/` i map z `public/`: przed zrzutem `npm run build`, potem `node zrzut.js <rzecz> <litera> <plik.html>`.

## Czeka na właściciela
1. Oceny na stronie. Najważniejsza: `konto.cennik` (plan Drużyna $19 / 7 miejsc, darmowe konta ograniczone do 3 meczów drużyny, 1 rywala i 3 tablic).
2. Kod dopiero po ocenie ≥ 80.

## Dalej
1. `db_list` kolekcji `oceny` → `R00/oceny.json` → `python tools/review/oceny.py docs/zespol/dzialy/konto/R00`.
2. Uzgodnić przed kodem: `/matches` i foldery (Drużyna, UI, Integracje), przyjmowanie .zst/.bz2 i wysyłanie w częściach robi Parser.
