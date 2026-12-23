"""Radar images in the app's one quiet style (violet floor, thin outline).

    npm run maps:webp                 # every map
    npm run maps:webp -- de_nuke ...  # only these

Reads public/maps/<map>_radar.png (straight from the game files, the source)
and writes
  <map>_radar.webp    2048 px, transparent outside the map, what every screen draws
  thumbs/<map>.webp   160 px and brighter, so the outline survives that size
and src/lib/utils/radar-layout.json, which src/lib/utils/maps.ts uses to place
positions on those pictures. Never edit it by hand. A map that is already in it
keeps its scale and offsets for good: saved tactic boards hold positions on the
picture. The boxes around what is drawn are measured on every run.

The source radars differ a lot in brightness (Nuke, Cache and Anubis are light),
which hid player dots and mistakes on them. Here every map gets the same floor
colour and the same detail contrast, so nothing filters or fades it at runtime.
The empty margin is cut and the second floor of Nuke and Vertigo sits next to
the first one, at the same scale, so both are always visible. Train's floors
have the same outline: they share one picture, and the lower one also gets its
own file for the screens that show one floor at a time (/callouts).

Every wall and door is a gap with an outline, however the game file draws it.
Spawn frames and hatching are removed; bombsite frames are one thin line,
fainter than the walls.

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

# Everything below is in source pixels: boxes are (x0, y0, x1, y1).
Box = tuple[int, int, int, int]
Polygon = list[tuple[int, int]]

# Bombsite frames (orange or red in the game files) and spawn frames (green).
SITE_FRAMES: dict[str, list[Box]] = {
    "de_ancient": [(267, 238, 352, 296), (716, 388, 816, 452)],
    "de_anubis": [(712, 198, 836, 312), (296, 467, 377, 542)],
    "de_cache": [(286, 217, 359, 328), (301, 778, 408, 879)],
    "de_dust2": [(163, 76, 262, 180), (772, 132, 856, 211)],
    "de_inferno": [(446, 174, 546, 273), (788, 633, 872, 758)],
    "de_mirage": [(195, 240, 278, 335), (512, 745, 600, 818)],
    "de_nuke": [(561, 482, 621, 551)],
    # Four strips: the reactor hatch inside has a red ring too.
    "de_nuke_lower": [(549, 512, 570, 604), (605, 512, 620, 604), (570, 512, 605, 534), (570, 596, 605, 604)],
    "de_overpass": [(423, 152, 590, 270), (683, 296, 746, 364)],
    "de_vertigo": [(190, 200, 264, 282), (662, 570, 780, 626)],
}
SPAWN_FRAMES: dict[str, list[Box]] = {
    "de_ancient": [(453, 74, 582, 233), (438, 832, 551, 940)],
    "de_anubis": [(348, 170, 514, 280), (370, 874, 594, 975)],
    "de_cache": [(29, 391, 155, 571), (848, 516, 970, 676)],
    "de_dust2": [(566, 147, 683, 276), (288, 866, 497, 965)],
    "de_inferno": [(880, 282, 952, 434), (66, 616, 136, 745)],
    "de_mirage": [(858, 308, 948, 428), (230, 645, 360, 780)],
    "de_nuke": [(152, 530, 262, 603), (777, 447, 896, 515)],
    "de_overpass": [(592, 880, 736, 1024)],
    "de_vertigo": [(512, 184, 633, 307), (314, 690, 495, 829)],
    "de_vertigo_lower": [(314, 690, 495, 829)],
}
# Walls and doors the game file paints as dark, opaque strokes: darker than
# the number inside the box.
WALL_STROKES: dict[str, list[tuple[float, Box]]] = {
    "de_anubis": [
        (0.08, box)
        for box in [(460, 164, 486, 188), (694, 228, 730, 318), (560, 494, 606, 520), (556, 560, 612, 569)]
    ],
    "de_nuke": [
        (0.48, (484, 478, 494, 510)),
        (0.48, (524, 446, 540, 510)),
        (0.4, (416, 446, 540, 584)),
        (0.4, (440, 584, 540, 616)),
        (0.4, (538, 538, 563, 587)),
        (0.4, (635, 448, 698, 527)),
        (0.4, (560, 630, 620, 672)),
    ],
    "de_vertigo": [(0.02, (320, 576, 358, 586))],
    "de_vertigo_lower": [(0.14, (558, 636, 563, 746)), (0.14, (558, 636, 634, 642))],
}
# Door wings, from the wall to the tip. Some are lighter than any threshold.
Line = tuple[tuple[float, float], tuple[float, float]]
DOORS: dict[str, list[Line]] = {
    "de_dust2": [
        ((263.5, 212), (254, 234)),
        ((261.5, 257), (270.5, 237.5)),
        ((444, 364.5), (465, 374.8)),
        ((491, 367.5), (470, 357)),
        ((688, 565), (704.5, 554.5)),
        ((727, 561), (710.5, 572.7)),
        ((688, 668), (705.5, 656.5)),
        ((727, 664), (710.7, 675)),
    ],
}
# Hatched floors (a bridge or grating over another floor): one even floor.
HATCHED: dict[str, list[Box]] = {
    "de_cache": [
        (340, 338, 452, 360),
        (340, 360, 359, 386),
        (375, 502, 442, 511),
        (307, 674, 319, 714),
        (288, 714, 319, 732),
    ],
    "de_inferno": [
        (335, 782, 363, 848),
        (479, 664, 490, 704),
        (611, 802, 623, 826),
        (616, 857, 623, 879),
        (698, 785, 738, 811),
        (778, 806, 804, 811),
        (844, 819, 857, 867),
    ],
    "de_mirage": [
        (432, 240, 440, 262),
        (440, 240, 447, 245),
        (432, 278, 456, 326),
        (432, 348, 456, 375),
        (443, 375, 454, 388),
        (642, 709, 660, 723),
        (636, 723, 681, 761),
        (636, 761, 670, 780),
    ],
    "de_train": [
        (366, 277, 424, 302),
        (350, 302, 366, 322),
        (366, 302, 408, 338),
        (350, 328, 395, 357),
        (393, 366, 430, 402),
        (400, 402, 430, 434),
        (360, 434, 430, 450),
        (315, 579, 341, 609),
        (380, 579, 433, 609),
    ],
    "de_train_lower": [
        (316, 333, 344, 379),
        (366, 277, 424, 302),
        (350, 302, 407, 332),
        (350, 332, 396, 358),
        (393, 366, 440, 409),
        (393, 409, 430, 450),
        (315, 578, 341, 609),
        (380, 578, 433, 609),
    ],
}
# The same where the game file leaves gaps between the stripes.
HATCHED_GAPS: dict[str, list[Box]] = {
    "de_cache": [(473, 445, 535, 484)],
    "de_dust2": [(618, 152, 680, 276)],
    "de_inferno": [(478, 704, 490, 753), (731, 785, 738, 793)],
    "de_train": [(350, 358, 378, 367), (350, 367, 393, 434), (341, 579, 380, 609)],
    "de_train_lower": [(409, 608, 433, 614)],
}
# Rooms the game file fades out towards the other floor, drawn whole.
FADED: dict[str, list[Box]] = {"de_vertigo": [(150, 398, 243, 521), (378, 580, 423, 686)]}
# Vertigo's lower picture runs on into the upper floor with no visible border,
# so its lower floor is cut out by hand.
LOWER_OUTLINE: dict[str, Polygon] = {
    "de_vertigo_lower": [
        (0, 406), (164, 406), (164, 397), (366, 397), (366, 399), (470, 399), (470, 370), (720, 370), (720, 566),
        (633, 566), (633, 725), (690, 725), (690, 783), (537, 783), (537, 566), (497, 566), (497, 1024), (0, 1024),
    ],
}  # fmt: skip
# Opaque in the game file, but not this floor: Vertigo's two shafts, the ragged
# end of Nuke's fading lobby and bits of Train's hatching.
NOT_FLOOR: dict[str, list[Box]] = {
    "de_nuke_lower": [(515, 384, 566, 397), (603, 384, 640, 397)],
    "de_train_lower": [(343, 276, 349, 360), (343, 276, 366, 302), (343, 450, 436, 566)],
    "de_vertigo_lower": [(475, 418, 519, 437), (475, 483, 519, 564)],
}
# Train's lower picture hatches the rooms above in a dark colour.
LOWER_MIN_LUMA = {"de_train_lower": 0.24}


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


def inside(boxes: list[Box]) -> np.ndarray:
    mask = np.zeros((SOURCE_PX, SOURCE_PX), bool)
    for x0, y0, x1, y1 in boxes:
        mask[y0:y1, x0:x1] = True
    return mask


def distance_to(line: Line) -> np.ndarray:
    (x0, y0), (x1, y1) = line
    y, x = np.mgrid[0:SOURCE_PX, 0:SOURCE_PX].astype(np.float32)
    dx, dy = x1 - x0, y1 - y0
    along = np.clip(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy), 0, 1)
    return np.hypot(x - x0 - along * dx, y - y0 - along * dy)


def floor_shape(name: str, luma: np.ndarray, alpha: np.ndarray) -> np.ndarray:
    """Where the floor is: the picture's alpha without other levels, faded
    leftovers and walls drawn as strokes."""
    alpha = np.where(inside(HATCHED_GAPS.get(name, [])) | (inside(FADED.get(name, [])) & (alpha > 0.02)), 1, alpha)
    if name in LOWER_OUTLINE:
        outline = np.zeros(alpha.shape, np.uint8)
        # fillPoly includes the last row and column of the polygon.
        cv2.fillPoly(outline, [np.array(LOWER_OUTLINE[name], np.int32)], 1)
        alpha = alpha * outline
    alpha = alpha * ~inside(NOT_FLOOR.get(name, []))
    if name in LOWER_MIN_LUMA:
        core = (luma * alpha > LOWER_MIN_LUMA[name]).astype(np.uint8)
        core = cv2.morphologyEx(core, cv2.MORPH_CLOSE, np.ones((7, 7)))
        core = cv2.morphologyEx(core, cv2.MORPH_OPEN, np.ones((5, 5)))
        # Closing also fills thin walls, so the picture's own alpha stays on top.
        alpha = alpha * core
    strokes = np.zeros(alpha.shape, bool)
    for darkest, box in WALL_STROKES.get(name, []):
        strokes |= (luma < darkest) & inside([box])
    alpha = np.where(keep_large(strokes, 12), 0, alpha)
    for door in DOORS.get(name, []):
        alpha = alpha * np.clip(distance_to(door) - 1.1, 0, 1)
    # Half-transparent pixels only smooth the edge of a real floor.
    solid = keep_large(alpha > 0.55, 60).astype(np.uint8)
    return (alpha * cv2.dilate(solid, np.ones((3, 3)))).astype(np.float32)


def flat_hatching(name: str, luma: np.ndarray, floor: np.ndarray) -> np.ndarray:
    """Every hatched floor in the average brightness of its stripes."""
    for box in HATCHED.get(name, []) + HATCHED_GAPS.get(name, []):
        area = inside([box])
        part = (area & floor).astype(np.float32)
        luma = np.where(area, blur(luma * part, 6) / (blur(part, 6) + 1e-6), luma)
    return luma


def spike(channel: np.ndarray, size: int) -> np.ndarray:
    """How much a thin line stands out of its surroundings, in 0-255 steps."""
    base = np.clip(channel + 128, 0, 255).astype(np.uint8)
    return base.astype(np.float32) - cv2.medianBlur(base, size)


def thin(mask: np.ndarray) -> np.ndarray:
    """Centre line, one pixel wide (Zhang-Suen)."""
    m = mask.astype(np.uint8)
    ring = [(1, 0), (1, -1), (0, -1), (-1, -1), (-1, 0), (-1, 1), (0, 1), (1, 1)]
    while True:
        before = m.sum()
        for one, two in (((0, 2, 4), (2, 4, 6)), ((0, 2, 6), (0, 4, 6))):
            p = [np.roll(m, shift, (0, 1)) for shift in ring]
            count = sum(p)
            turns = sum((p[i] == 0) & (p[(i + 1) % 8] == 1) for i in range(8))
            ends = (p[one[0]] * p[one[1]] * p[one[2]] == 0) & (p[two[0]] * p[two[1]] * p[two[2]] == 0)
            m = np.where((m == 1) & (count >= 2) & (count <= 6) & (turns == 1) & ends, 0, m).astype(np.uint8)
        if m.sum() == before:
            return m


def frames(name: str, bgr: np.ndarray, luma: np.ndarray, alpha: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Brightness without the coloured frames, the bombsite lines, and where a
    spawn frame glowed (0-1)."""
    b, g, r = (bgr[..., i] * (alpha > 0.5) for i in range(3))
    site_area, spawn_area = inside(SITE_FRAMES.get(name, [])), inside(SPAWN_FRAMES.get(name, []))
    warm, cool = r - b, g - np.maximum(r, b)
    line = keep_large((spike(warm, 9) > 14) & (r > g + 8) & site_area, 24)
    green = np.clip(spike(cool, 41), 0, None) * (spawn_area & (cool > 4))
    frame = line | (green > 40)
    # Spawn frames glow: bare floor gets the brightness of the floor around, an
    # object in the glow only loses the tint.
    glow = cv2.dilate((green > 6).astype(np.uint8), np.ones((5, 5))) > 0
    # The floor is darker along the walls: not a sample of its brightness.
    away = cv2.erode((alpha > 0.5).astype(np.uint8), np.ones((9, 9))) > 0
    plain = (away & ~frame & ~glow).astype(np.float32)
    around = blur(luma * plain, 8) / (blur(plain, 8) + 1e-6)
    untinted = luma - 0.7 * green / 255
    bare = (luma > around - 0.07) & (untinted < around + 0.07) & (around > 0.02)
    luma = np.where(glow & bare, around, untinted)
    hole = cv2.dilate(frame.astype(np.uint8), np.ones((3, 3)))
    filled = cv2.inpaint(np.clip(luma * 255, 0, 255).astype(np.uint8), hole, 3, cv2.INPAINT_TELEA)
    luma = np.where(hole > 0, filled / np.float32(255), luma)
    off_frame = cv2.distanceTransform((green <= 40).astype(np.uint8), cv2.DIST_L2, 5)
    return luma, thin(line).astype(np.float32), np.clip(1.8 - off_frame / 10, 0, 1)


Layers = tuple[np.ndarray, np.ndarray, np.ndarray]


def floor_layers(name: str) -> Layers:
    """Alpha, detail and bombsite lines of one floor, at source size. Detail =
    brightness against the blurred surroundings, normalised per map."""
    bgr, alpha = load(name)
    luma = (bgr @ np.array([0.0722, 0.7152, 0.2126], np.float32)) / 255
    shape = floor_shape(name, luma, alpha)
    luma, line, glow = frames(name, bgr, luma, alpha)
    luma = flat_hatching(name, luma, alpha > 0.5)
    alpha = shape
    around = blur(luma * alpha, 14) / (blur(alpha, 14) + 1e-4)
    floor = alpha > 0.5
    detail = (luma - around) * floor
    detail = detail / (detail[floor].std() + 1e-4)
    # What the glow leaves is faint; walls and crates stand out more.
    detail *= 1 - glow * (1 - np.clip(np.abs(detail) - 1, 0, 1))
    detail = np.clip(detail, -2.2, 2.2)
    return alpha, detail.astype(np.float32), line


def place(layer: np.ndarray, k: float, dx: float, dy: float) -> np.ndarray:
    """Source layer onto the output picture: out = source * k + (dx, dy), in 1024 px units."""
    s = OUT_PX / SOURCE_PX
    # Pixel centres, so that the picture and the world transform agree.
    m = np.array([[k * s, 0, dx * s + (k * s - 1) / 2], [0, k * s, dy * s + (k * s - 1) / 2]], np.float32)
    return cv2.warpAffine(layer, m, (OUT_PX, OUT_PX), flags=cv2.INTER_CUBIC)


def paint(alpha: np.ndarray, detail: np.ndarray, line: np.ndarray) -> np.ndarray:
    shape = np.clip((blur(np.clip(alpha, 0, 1), 1.6) - 0.5) * 2.2 + 0.5, 0, 1)
    detail = np.clip(blur(detail, 0.8) / 2.2, -1, 1)[..., None]
    distance = cv2.distanceTransform((shape > 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    edge = np.clip(1 - np.abs(distance - 2) / 2, 0, 1)[..., None] * 0.8
    colour = np.where(detail > 0, FLOOR + (LIGHT - FLOOR) * detail * 0.55, FLOOR - (DARK - FLOOR) * detail * 0.75)
    site = np.clip(blur(line, 1) * 1.8, 0, 1)[..., None] * 0.4
    colour = colour * (1 - site) + OUTLINE * site
    colour = colour * (1 - edge) + OUTLINE * edge
    out = np.dstack([np.clip(colour, 0, 255), shape * 255]).astype(np.uint8)
    out[shape <= 0] = 0
    return out


def bounds(alpha: np.ndarray) -> list[int]:
    """Box around the floor on a picture or a source layer, in 1024 px units."""
    ys, xs = np.nonzero(alpha > 0.5)
    k = SOURCE_PX / alpha.shape[0]
    return [round(float(v) * k) for v in (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)]


def new_layout(name: str, upper: np.ndarray, lower: np.ndarray | None) -> dict:
    """Scale and offsets of a map that isn't in the layout file yet."""
    boxes = [bounds(upper)]
    ox, oy = LOWER_OFFSET.get(name, (0, 0))
    if lower is not None:
        x0, y0, x1, y1 = bounds(lower)
        boxes.append([x0 + ox, y0 + oy, x1 + ox, y1 + oy])
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    k = round(FILL * SOURCE_PX / max(x1 - x0, y1 - y0), 4)
    dx = round(SOURCE_PX / 2 - (x0 + x1) / 2 * k, 2)
    dy = round(SOURCE_PX / 2 - (y0 + y1) / 2 * k, 2)
    layout: dict = {"k": k, "upper": [dx, dy]}
    if name in LOWER_OFFSET:
        layout["lower"] = [round(dx + ox * k, 2), round(dy + oy * k, 2)]
    return layout


def build(name: str, layout: dict | None) -> tuple[dict[str, np.ndarray], dict]:
    """The pictures of one map by file name, and its layout."""
    upper = floor_layers(name)
    lower = floor_layers(f"{name}_lower") if (DIR / f"{name}_lower_radar.png").exists() else None
    layout = dict(layout or new_layout(name, upper[0], lower[0] if lower else None))
    a, d, line = (place(layer, layout["k"], *layout["upper"]) for layer in upper)
    pictures = {}
    if lower:
        la, ld, ll = (place(layer, layout["k"], *layout.get("lower", layout["upper"])) for layer in lower)
        if name in LOWER_OFFSET:
            layout["lowerBox"] = bounds(la)
        else:
            pictures[f"{name}_lower"] = paint(la, ld, ll)
        d = np.where(a > 0.5, d, ld)
        a, line = np.maximum(a, la), np.maximum(line, ll)
    layout["content"] = bounds(a)
    pictures[name] = paint(a, d, line)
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
        pictures, layouts[name] = build(name, layouts.get(name))
        for file, img in pictures.items():
            print(f"{file}: {write_webp(DIR / f'{file}_radar.webp', img, 72)}")
        write_webp(DIR / "thumbs" / f"{name}.webp", thumbnail(pictures[name]), 80)
    LAYOUT.write_text(json.dumps(dict(sorted(layouts.items())), indent=2) + "\n")


if __name__ == "__main__":
    main()
