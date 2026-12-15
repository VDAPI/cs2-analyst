# Strona ocen rund

- Artefakt: „CS2 Analyst: oceny rund”, slug: (uzupełnia Prowadzący po pierwszej publikacji)
- Folder strony (stały, rośnie z rundami): `/mnt/project-files/zespol/strona/`
- Oceny: baza strony, kolekcja `oceny`, dokument `<runda>__<rzecz>` = `{ runda, rzecz, wersja, ocena (0–100), notatka, czas, zrodlo }`.
- Publikacja kolejnej rundy: `python tools/review/build.py docs/zespol/<dzial>/RNN` → `publish_files` (slug wyżej,
  `base_version` z `get_artifact`, tryb patch, pliki: `index.html`, `dane.js`, `dane.json`, nowe `img/<runda>/*`).
