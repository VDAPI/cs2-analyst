# Strona ocen rund

- Artefakt: „CS2 Analyst: oceny rund”, slug: 89aabfcd-f85c-46bb-acdf-ddff49d0c291 (https://claude.ai/artifact/Hzz1nFCiQ4QjnZwND7Pjzp), baza `db` zadeklarowana (2026-12-15)
- Folder strony (stały, rośnie z rundami): `/mnt/project-files/zespol/strona/`
- Oceny: baza strony, kolekcja `oceny`, dokument `<runda>__<rzecz>` = `{ runda, rzecz, wersja, ocena (0–100), notatka, czas, zrodlo }`.
- Publikacja kolejnej rundy: `python tools/review/build.py docs/zespol/<dzial>/RNN` → `publish_files` (slug wyżej,
  `base_version` z `get_artifact`, tryb patch, pliki: `index.html`, `dane.js`, `dane.json`, nowe `img/<runda>/*`).
