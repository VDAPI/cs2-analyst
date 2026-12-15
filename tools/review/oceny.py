"""Turn owner ratings into next-round decisions (docs/ZESPOL.md sections 4 and 8).

Usage: python tools/review/oceny.py docs/zespol/<area>/RNN

Reads RNN/karty.json and RNN/oceny.json. oceny.json may be:
  - the "Kopiuj oceny" text: {"runda": ..., "oceny": [ {rzecz, ocena, notatka, ...}, ... ]}
  - a list of rating objects (e.g. db_list output data fields)
Writes RNN/oceny.md with one decision per card.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

BANDS = [
    (80, "zostaje", "zamrozić; integracja i drobny szlif z notatki"),
    (60, "popraw", "ta sama koncepcja, zmiany z notatki i krytyka"),
    (40, "popraw mocno", "dyrektor dopisuje 2 kierunki, agent robi lepszy"),
    (20, "nowe podejście", "2 warianty A/B na następnej stronie"),
    (0, "od nowa", "nowy brief od dyrektora, stara wersja do archiwum"),
]


def decide(score):
    if score is None:
        return "bez oceny", "karta wraca w następnej rundzie bez zmian"
    for low, name, what in BANDS:
        if score >= low:
            return name, what
    return BANDS[-1][1], BANDS[-1][2]


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    rd = Path(sys.argv[1])
    cards = json.loads((rd / "karty.json").read_text(encoding="utf-8"))
    raw = json.loads((rd / "oceny.json").read_text(encoding="utf-8"))
    items = raw["oceny"] if isinstance(raw, dict) else raw
    by_id = {}
    for it in items:
        it = it.get("data", it)
        if it.get("runda") and it["runda"] != cards["id"]:
            continue
        by_id[it["rzecz"]] = it

    lines = [f"# Oceny rundy {cards['id']}", "", "| Rzecz | Wersja | Ocena | Decyzja | Co dalej | Notatka |", "|---|---|---|---|---|---|"]
    count = {}
    for c in cards["karty"]:
        r = by_id.get(c["id"], {})
        score = r.get("ocena")
        name, what = decide(score)
        count[name] = count.get(name, 0) + 1
        note = (r.get("notatka") or "").replace("|", "/").replace("\n", " ")
        lines.append(f"| `{c['id']}` | {c.get('wersja', '')} | {'' if score is None else score} | {name} | {what} | {note} |")
    lines += ["", "Podsumowanie: " + ", ".join(f"{k} {v}" for k, v in count.items()), "",
              "Notatki z powtarzającym się wzorcem dopisz do docs/zespol/GUST.md."]
    (rd / "oceny.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
