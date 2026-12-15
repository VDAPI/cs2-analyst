"""Build the round review page (docs/ZESPOL.md section 8).

Usage: python tools/review/build.py docs/zespol/<area>/RNN [--out DIR]

Reads RNN/karty.json, copies images (resized JPEG, max 1280 px) into DIR/img/<round id>/,
adds the round to DIR/dane.js (all rounds, newest first) and copies index.html.
Image paths in karty.json are relative to the karty.json folder (or absolute).
"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None

HERE = Path(__file__).resolve().parent
DEFAULT_OUT = Path("/mnt/project-files/zespol/strona")
MAX_SIDE = 1280
REQUIRED = ("id", "tytul", "dzial", "etap", "opis")


def load_rounds(out: Path) -> list[dict]:
    data = out / "dane.json"
    if data.exists():
        return json.loads(data.read_text(encoding="utf-8"))["rundy"]
    return []


def copy_image(src: Path, dst_dir: Path, stem: str, max_side: int = MAX_SIDE) -> str:
    dst_dir.mkdir(parents=True, exist_ok=True)
    if Image is None:
        dst = dst_dir / f"{stem}{src.suffix.lower()}"
        shutil.copyfile(src, dst)
        return dst.name
    dst = dst_dir / f"{stem}.jpg"
    with Image.open(src) as im:
        im = im.convert("RGB")
        im.thumbnail((max_side, max_side))
        im.save(dst, "JPEG", quality=86)
    return dst.name


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("round_dir", type=Path)
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT)
    ap.add_argument("--max-side", type=int, default=MAX_SIDE, help="longest image side (maps with small text: 2400)")
    args = ap.parse_args()

    src = json.loads((args.round_dir / "karty.json").read_text(encoding="utf-8"))
    rid = src["id"]
    out: Path = args.out
    out.mkdir(parents=True, exist_ok=True)

    cards = []
    seen = set()
    for card in src["karty"]:
        missing = [k for k in REQUIRED if not card.get(k)]
        if missing:
            print(f"card {card.get('id')}: missing {missing}", file=sys.stderr)
            return 1
        if card["id"] in seen:
            print(f"duplicate card id {card['id']}", file=sys.stderr)
            return 1
        seen.add(card["id"])
        imgs = []
        for j, p in enumerate(card.get("obrazy", [])):
            path = Path(p)
            if not path.is_absolute():
                path = args.round_dir / path
            safe = card["id"].replace(".", "_")
            name = copy_image(path, out / "img" / rid, f"{safe}_{j + 1}", args.max_side)
            imgs.append(f"img/{rid}/{name}")
        cards.append({**card, "obrazy": imgs})

    entry = {
        "id": rid,
        "tytul": src.get("tytul", rid),
        "obszar": src.get("obszar", ""),
        "opis": src.get("opis", ""),
        "data": src.get("data", ""),
        "karty": cards,
    }
    rounds = [r for r in load_rounds(out) if r["id"] != rid]
    rounds.insert(0, entry)
    payload = {"rundy": rounds}
    (out / "dane.json").write_text(json.dumps(payload, ensure_ascii=False, indent=1), encoding="utf-8")
    js = json.dumps(payload, ensure_ascii=False).replace("<", "\\u003c")
    (out / "dane.js").write_text(f"window.RUNDY = {js};\n", encoding="utf-8")
    shutil.copyfile(HERE / "index.html", out / "index.html")
    print(f"round {rid}: {len(cards)} cards -> {out}")
    print("publish files: index.html, dane.js, dane.json, " + ", ".join(i for c in cards for i in c["obrazy"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
