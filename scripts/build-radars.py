"""Radar images in the app's one quiet style (violet floor, thin outline).

    npm run maps:webp                 # every map
    npm run maps:webp -- de_nuke ...  # only these

Reads public/maps/<map>_radar.png (straight from the game files, the source)
and writes
  <map>_radar.webp    2048 px, transparent outside the map, what every screen draws
  thumbs/<map>.webp   160 px and brighter, so the outline survives that size

The source radars differ a lot in brightness (Nuke, Cache and Anubis are light),
which hid player dots and mistakes on them. Here every map gets the same floor
colour and the same detail contrast, so nothing filters or fades it at runtime.
Positions are untouched: the picture still covers the full square in
src/lib/utils/maps.ts, only at twice the resolution.

Needs: python3 -m pip install opencv-python-headless numpy
"""
import sys
from pathlib import Path

import cv2
import numpy as np

DIR = Path(__file__).resolve().parent.parent / "public" / "maps"
SOURCE_PX = 1024
OUT_PX = 2048
THUMB_PX = 160
THUMB_GAIN = 1.5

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


def render(name: str) -> np.ndarray:
    bgr, alpha = load(name)
    luma = (bgr @ np.array([0.0722, 0.7152, 0.2126], np.float32)) / 255
    if name.endswith("_lower"):
        alpha = lower_level_only(name, bgr, luma, alpha)

    # Detail = brightness against the blurred surroundings, normalised per map.
    around = blur(luma * alpha, 14) / (blur(alpha, 14) + 1e-4)
    inside = alpha > 0.5
    detail = (luma - around) * inside
    detail = np.clip(detail / (detail[inside].std() + 1e-4), -2.2, 2.2).astype(np.float32)

    def up(a: np.ndarray) -> np.ndarray:
        return cv2.resize(a.astype(np.float32), (OUT_PX, OUT_PX), interpolation=cv2.INTER_CUBIC)

    shape = np.clip((blur(np.clip(up(alpha), 0, 1), 1.6) - 0.5) * 2.2 + 0.5, 0, 1)
    detail = np.clip(blur(up(detail), 0.8) / 2.2, -1, 1)[..., None]
    distance = cv2.distanceTransform((shape > 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    edge = np.clip(1 - np.abs(distance - 2) / 2, 0, 1)[..., None] * 0.8

    colour = np.where(detail > 0, FLOOR + (LIGHT - FLOOR) * detail * 0.55, FLOOR - (DARK - FLOOR) * detail * 0.75)
    colour = colour * (1 - edge) + OUTLINE * edge
    out = np.dstack([np.clip(colour, 0, 255), shape * 255]).astype(np.uint8)
    out[shape <= 0] = 0
    return out


def write_webp(path: Path, img: np.ndarray, quality: int) -> str:
    cv2.imwrite(str(path), img, [cv2.IMWRITE_WEBP_QUALITY, quality])
    return f"{path.stat().st_size / 1024:.0f} KiB"


def main() -> None:
    names = sys.argv[1:] or sorted(p.name.removesuffix("_radar.png") for p in DIR.glob("*_radar.png"))
    (DIR / "thumbs").mkdir(exist_ok=True)
    for name in names:
        img = render(name)
        full = write_webp(DIR / f"{name}_radar.webp", img, 72)
        # Averaging colours of transparent pixels would darken the outline: weigh by alpha.
        a = img[..., 3:].astype(np.float32) / 255
        small_a = cv2.resize(a, (THUMB_PX, THUMB_PX), interpolation=cv2.INTER_AREA)[..., None]
        small = cv2.resize(img[..., :3] * a, (THUMB_PX, THUMB_PX), interpolation=cv2.INTER_AREA) / (small_a + 1e-4)
        thumb = np.dstack([np.clip(small * THUMB_GAIN, 0, 255), small_a * 255]).astype(np.uint8)
        print(f"{name}: {full}, thumb {write_webp(DIR / 'thumbs' / f'{name}.webp', thumb, 80)}")


if __name__ == "__main__":
    main()
