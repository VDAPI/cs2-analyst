"""Radar images in the app's one quiet style (violet floor, thin outline).

    npm run maps:webp                 # every map
    npm run maps:webp -- de_nuke ...  # only these

Reads public/maps/<map>_radar.png (straight from the game files, the source)
and writes
  <map>_radar.webp    2048 px, transparent outside the map, what every screen draws
  thumbs/<map>.webp   160 px and brighter, so the outline survives that size
and src/lib/utils/radar-layout.json, which src/lib/utils/maps.ts uses to place
positions on those pictures. Never edit it by hand.

The source radars differ a lot in brightness (Nuke, Cache and Anubis are light),
which hid player dots and mistakes on them. Here every map gets the same floor
colour and the same detail contrast, so nothing filters or fades it at runtime.
The empty margin is cut and the second floor of Nuke and Vertigo sits next to
the first one, at the same scale, so both are always visible. Train's floors
have the same outline: they share one picture, and the lower one also gets its
own file for the screens that show one floor at a time (/callouts).

Needs: python3 -m pip install opencv-python-headless numpy
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / "public" / "maps"
LAYOUT = ROOT / "src" / "lib" / "utils" / "radar-layout.json"
SOURCE_PX = 1024
OUT_PX = 2048
THUMB_PX = 160
THUMB_GAIN = 1.5
# Part of the picture the map fills (the rest is an even margin).
FILL = 0.95
# Where the lower floor goes, in source pixels from where the game draws it
# (over the upper floor): below it, in a corner the upper floor leaves empty.
LOWER_OFFSET = {"de_nuke": (-416, 362), "de_vertigo": (396, 548)}

# BGR, between the surface-3 and surface-4 tokens of src/styles/globals.css.
FLOOR = np.array([0x3D, 0x22, 0x27], np.float32)
LIGHT = np.array([0xA8, 0x83, 0x8A], np.float32)
DARK = np.array([0x19, 0x0E, 0x10], np.float32)
OUTLINE = np.array([0xEE, 0xB0, 0xBE], np.float32)

# Brightness from which a pixel belongs to the lower level (the rest of that
# picture is the upper level, dimmed). Vertigo's lower level is darker.
LOWER_THRESHOLD = {"de_vertigo_lower": 0.17}
LOWER_THRESHOLD_DEFAULT = 0.24


def blur(a: np.ndarray, sigma: float) -> np.ndarray:
    return cv2.GaussianBlur(a, (0, 0), sigma)


def keep_large(mask: np.ndarray, min_area: int) -> np.ndarray:
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    return np.isin(labels, [i for i in range(1, count) if stats[i, cv2.CC_STAT_AREA] >= min_area])


def load(name: str) -> tuple[np.ndarray, np.ndarray]:
    img = cv2.imread(str(DIR / f"{name}_radar.png"), cv2.IMREAD_UNCHANGED)
    if img is None or img.shape != (SOURCE_PX, SOURCE_PX, 4):
        raise SystemExit(f"{name}: expected a {SOURCE_PX}x{SOURCE_PX} RGBA png")
    img = img.astype(np.float32)
    alpha = img[..., 3] / 255
    # Some game files have a bright line along the picture's border.
    alpha[:3] = alpha[-3:] = 0
    alpha[:, :3] = alpha[:, -3:] = 0
    return img[..., :3], alpha * keep_large(alpha > 0.15, 60)


def lower_level_only(name: str, bgr: np.ndarray, luma: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    brightness = bgr.max(-1) / 255 if "vertigo" in name else luma
    core = (brightness * alpha > LOWER_THRESHOLD.get(name, LOWER_THRESHOLD_DEFAULT)).astype(np.uint8)
    core = cv2.morphologyEx(core, cv2.MORPH_CLOSE, np.ones((7, 7)))
    core = cv2.morphologyEx(core, cv2.MORPH_OPEN, np.ones((5, 5)))
    return keep_large(core, 400).astype(np.float32)


def bounds(alpha: np.ndarray) -> tuple[int, int, int, int]:
    ys, xs = np.where(alpha > 0.15)
    return int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1


def floor_layers(name: str) -> tuple[np.ndarray, np.ndarray]:
    """Alpha and detail of one floor, at source size. Detail = brightness
    against the blurred surroundings, normalised per map."""
    bgr, alpha = load(name)
    luma = (bgr @ np.array([0.0722, 0.7152, 0.2126], np.float32)) / 255
    if name.endswith("_lower"):
        alpha = lower_level_only(name, bgr, luma, alpha)
    around = blur(luma * alpha, 14) / (blur(alpha, 14) + 1e-4)
    inside = alpha > 0.5
    detail = (luma - around) * inside
    detail = np.clip(detail / (detail[inside].std() + 1e-4), -2.2, 2.2)
    return alpha.astype(np.float32), detail.astype(np.float32)


def place(layer: np.ndarray, k: float, dx: float, dy: float) -> np.ndarray:
    """Source layer onto the output picture: out = source * k + (dx, dy), in 1024 px units."""
    s = OUT_PX / SOURCE_PX
    # Pixel centres, so that the picture and the world transform agree.
    m = np.array([[k * s, 0, dx * s + (k * s - 1) / 2], [0, k * s, dy * s + (k * s - 1) / 2]], np.float32)
    return cv2.warpAffine(layer, m, (OUT_PX, OUT_PX), flags=cv2.INTER_CUBIC)


def paint(alpha: np.ndarray, detail: np.ndarray) -> np.ndarray:
    shape = np.clip((blur(np.clip(alpha, 0, 1), 1.6) - 0.5) * 2.2 + 0.5, 0, 1)
    detail = np.clip(blur(detail, 0.8) / 2.2, -1, 1)[..., None]
    distance = cv2.distanceTransform((shape > 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    edge = np.clip(1 - np.abs(distance - 2) / 2, 0, 1)[..., None] * 0.8
    colour = np.where(detail > 0, FLOOR + (LIGHT - FLOOR) * detail * 0.55, FLOOR - (DARK - FLOOR) * detail * 0.75)
    colour = colour * (1 - edge) + OUTLINE * edge
    out = np.dstack([np.clip(colour, 0, 255), shape * 255]).astype(np.uint8)
    out[shape <= 0] = 0
    return out


def build(name: str) -> tuple[dict[str, np.ndarray], dict]:
    """The pictures of one map by file name, and its layout."""
    alpha, detail = floor_layers(name)
    boxes = [bounds(alpha)]
    lower = floor_layers(f"{name}_lower") if (DIR / f"{name}_lower_radar.png").exists() else None
    ox, oy = LOWER_OFFSET.get(name, (0, 0))
    if lower:
        x0, y0, x1, y1 = bounds(lower[0])
        boxes.append((x0 + ox, y0 + oy, x1 + ox, y1 + oy))
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    k = round(FILL * SOURCE_PX / max(x1 - x0, y1 - y0), 4)
    dx = round(SOURCE_PX / 2 - (x0 + x1) / 2 * k, 2)
    dy = round(SOURCE_PX / 2 - (y0 + y1) / 2 * k, 2)

    def on_picture(b: tuple[float, float, float, float]) -> list[int]:
        return [round(b[0] * k + dx), round(b[1] * k + dy), round(b[2] * k + dx), round(b[3] * k + dy)]

    layout: dict = {"k": k, "upper": [dx, dy], "content": on_picture((x0, y0, x1, y1))}
    a, d = place(alpha, k, dx, dy), place(detail, k, dx, dy)
    pictures = {}
    if lower:
        ldx, ldy = round(dx + ox * k, 2), round(dy + oy * k, 2)
        la, ld = place(lower[0], k, ldx, ldy), place(lower[1], k, ldx, ldy)
        if name in LOWER_OFFSET:
            layout["lower"] = [ldx, ldy]
            layout["lowerBox"] = on_picture(boxes[1])
        else:
            pictures[f"{name}_lower"] = paint(la, ld)
        d = np.where(a > 0.5, d, ld)
        a = np.maximum(a, la)
    pictures[name] = paint(a, d)
    return pictures, layout


def write_webp(path: Path, img: np.ndarray, quality: int) -> str:
    cv2.imwrite(str(path), img, [cv2.IMWRITE_WEBP_QUALITY, quality])
    return f"{path.stat().st_size / 1024:.0f} KiB"


def thumbnail(img: np.ndarray) -> np.ndarray:
    # Averaging colours of transparent pixels would darken the outline: weigh by alpha.
    a = img[..., 3:].astype(np.float32) / 255
    size = (THUMB_PX, THUMB_PX)
    small_a = cv2.resize(a, size, interpolation=cv2.INTER_AREA)[..., None]
    small = cv2.resize(img[..., :3] * a, size, interpolation=cv2.INTER_AREA) / (small_a + 1e-4)
    return np.dstack([np.clip(small * THUMB_GAIN, 0, 255), small_a * 255]).astype(np.uint8)


def main() -> None:
    sources = sorted(p.name.removesuffix("_radar.png") for p in DIR.glob("*_radar.png"))
    maps = sys.argv[1:] or [n for n in sources if not n.endswith("_lower")]
    layouts = json.loads(LAYOUT.read_text()) if LAYOUT.exists() else {}
    (DIR / "thumbs").mkdir(exist_ok=True)
    for name in maps:
        pictures, layouts[name] = build(name)
        for file, img in pictures.items():
            print(f"{file}: {write_webp(DIR / f'{file}_radar.webp', img, 72)}")
        write_webp(DIR / "thumbs" / f"{name}.webp", thumbnail(pictures[name]), 80)
    LAYOUT.write_text(json.dumps(dict(sorted(layouts.items())), indent=2) + "\n")


if __name__ == "__main__":
    main()
