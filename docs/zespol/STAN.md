# Stan startu zespołu (wznowienie pracy)

Zrobione 2026-12-15 (wątek „Przebudować aplikację zespołem agentów”):
- Struktura zespołu w repo: `docs/ZESPOL.md`, `docs/zespol/{SZABLON-PROJEKTU,_SZABLON-KARTY,GUST,PODZIAL,STRONA}.md`,
  role w `.claude/agents/`, generator strony `tools/review/` (z repo Vaelthorn, kolory Violet Lime).
- Podział na 11 działów **zatwierdzony** przez właściciela; lista funkcjonalności w `PODZIAL.md`.
- Strona ocen opublikowana (pusta, baza `oceny` gotowa): `STRONA.md`.
- Plany: runda 0 `kalibracja/PLAN.md`, przewodnik stylu `styl/PLAN.md`.

Następne kroki (gdy właściciel wznowi, nic nie startuje samo):
1. Runda 0: zrzuty 7 istniejących ekranów → `kalibracja/R00/karty.json` → `build.py` → publikacja → oceny właściciela.
2. Przewodnik stylu: 3 kierunki makiety → krytyk → strona → wybór właściciela → `styl/STYL.md`.
3. Prowadzący otwiera wątki działów (kolejność w `PODZIAL.md`), każdy zaczyna od `KARTA.md` i audytu bez zmian w kodzie.
