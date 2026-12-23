/**
 * Which names /callouts writes on the map, how big and where. A name lies on
 * its own field, in smaller print if it must (never under 12 px); one that
 * still doesn't fit is a plate touching its field. It never lies on another
 * field, and names never cover each other. Pure: no canvas, the caller says
 * how wide a text is. Covered by `npm run test:callouts`.
 */
import type { Pt } from "@/lib/canvas/zone-mask";
import { overlaps, placeLabels, type Box, type LabelRequest, type PlacedLabel } from "@/lib/canvas/zone-regions";
import { fieldOf, ownerIdAt, sitesOf, type Area, type Field, type Lit, type Scene, type Spot } from "./callout-scene";

export const LABEL_PX = { plain: 13, small: 12 };

export interface LabelText {
  text: string;
  /** Bombsites of a T lane, in the side's colour after the name; "" = none. */
  sub: string;
  px: number;
  weight: 600 | 700;
  /** A name from the game, quieter than a drawn zone. */
  quiet?: boolean;
  /** Doesn't fit its field: a plate touching it. "picked" = of what is picked or pointed at. */
  plate?: "field" | "picked";
}
export type PlacedName = PlacedLabel<LabelText>;

export interface LabelInput {
  scene: Scene | null;
  /** Screen = tool canvas × s + (tx, ty). */
  view: { s: number; tx: number; ty: number };
  width: number;
  height: number;
  /** Width of a text in pixels. */
  measure: (text: string, px: number, weight: 600 | 700) => number;
  /** Floor of a point of the tool canvas. */
  floorOf: (p: Pt) => string;
  /** Names of drawn zones and of suggestions on the map: both are written whenever they fit. */
  zones: ReadonlySet<string>;
  /** "▼ Dół" and where it starts. */
  sign: { text: string; at: Pt } | null;
  picked: Lit | null;
  pointed: Lit | null;
  /** The zone in the editor: its name so far, its shape, and its corners when they can be dragged. */
  edited: { name: string; spot: Spot; corners: Pt[] } | null;
  /** Hidden under buttons or a hint. */
  covered: Box[];
}

interface GroupStyle {
  size: "big" | "plain" | "small";
  sub: string;
}

/** Ways to write a CT position or a T lane on its field, best first. A lane never loses its bombsite: "Con → A", then "Con A". */
export const groupLabels = (sites: string): GroupStyle[] =>
  sites
    ? [
        { size: "big", sub: `→ ${sites}` },
        { size: "plain", sub: `→ ${sites}` },
        { size: "plain", sub: sites },
        { size: "small", sub: sites },
      ]
    : (["big", "plain", "small"] as const).map((size) => ({ size, sub: "" }));

/** Middle of a w × h name next to a shape without ground: above, below, right, left. Screen pixels. */
export const besideSpots = ([x0, y0, x1, y1]: Box, w: number, h: number, gap = 2): Pt[] => [
  [(x0 + x1) / 2, y0 - gap - h / 2],
  [(x0 + x1) / 2, y1 + gap + h / 2],
  [x1 + gap + w / 2, (y0 + y1) / 2],
  [x0 - gap - w / 2, (y0 + y1) / 2],
];

const PLATE_STEP = 2;
/** How far past its own size a plate looks for room, in screen pixels. */
const PLATE_REACH = 24;

/**
 * Middles for a w × h plate around `at` (screen pixels), best first. It
 * touches its field, its middle is nearer to that field than to any other, and
 * the less it covers of the others' ground, the better.
 */
export function plateSpots(field: Field, view: LabelInput["view"], [ax, ay]: Pt, w: number, h: number, width: number, height: number): Pt[] {
  const out: Array<{ p: Pt; cost: number }> = [];
  const ask = (is: Field["on"], px: number, py: number) => is((px - view.tx) / view.s, (py - view.ty) / view.s);
  const X = Math.ceil((w / 2 + PLATE_REACH) / PLATE_STEP);
  const Y = Math.ceil((h / 2 + PLATE_REACH) / PLATE_STEP);
  for (let j = -Y; j <= Y; j++)
    for (let i = -X; i <= X; i++) {
      const [x, y] = [ax + i * PLATE_STEP, ay + j * PLATE_STEP];
      if (x < w / 2 + 2 || y < h / 2 + 2 || x > width - w / 2 - 2 || y > height - h / 2 - 2) continue;
      // Clearly nearer, not just by a pixel.
      if (![[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]].every(([dx, dy]) => ask(field.near, x + dx, y + dy))) continue;
      let own = 0;
      let others = 0;
      for (let r = 0; r <= 2; r++)
        for (let c = 0; c <= 6; c++) {
          const [px, py] = [x + (c / 6 - 0.5) * w, y + (r / 2 - 0.5) * h];
          if (ask(field.on, px, py)) own++;
          else if (ask(field.other, px, py)) others++;
        }
      if (own > 0) out.push({ p: [x, y], cost: Math.hypot(i, j) * PLATE_STEP + others * 2 + Math.max(0, 4 - own) * 5 });
    }
  return out.sort((a, b) => a.cost - b.cost).map((o) => o.p);
}

const MAX_MOVES = 120;
/** Moving another name costs as much as this many places further down one's own list. */
const PUSH_COST = 1000;

/**
 * In a crowd (T lanes of Nuke on a phone) the names placed first can take all
 * the room around a later one. Then plates push each other: the one without
 * room takes the spot that moves the fewest others, and those look for a new
 * one. With no room for all, a name also written on the other floor gives way.
 */
function makeRoom(placed: PlacedName[], plates: LabelRequest<LabelText>[], covered: Box[]): PlacedName[] {
  const movable = placed.filter((l) => l.once?.startsWith("group:"));
  const rest = placed.filter((l) => !movable.includes(l));
  const fixed = [...covered, ...rest.map((l) => l.box)];
  const wanted = new Map(plates.map((q) => [q.once!, { q, spots: q.spots!() }]));
  for (;;) {
    const now = new Map(movable.map((l) => [l.once!, l]));
    const moves = new Map<string, number>();
    const used = new Map<string, number>();
    const queue = [...wanted.keys()].filter((key) => !now.has(key));
    for (let n = 0; n < MAX_MOVES && queue.length > 0; n++) {
      const key = queue.shift()!;
      const { q, spots } = wanted.get(key)!;
      let pick = { i: 0, x: 0, y: 0, box: [0, 0, 0, 0] as Box, out: [] as string[], cost: Infinity };
      spots.forEach(([x, y], i) => {
        const box: Box = [x - q.w / 2, y - q.h / 2, x + q.w / 2, y + q.h / 2];
        if (fixed.some((f) => overlaps(f, box))) return;
        const out = [...now].filter(([, l]) => overlaps(l.box, box)).map(([k]) => k);
        // A name pushed around already is dearer to push, and a spot tried before to try again: names don't take turns for ever.
        const cost = i + PUSH_COST * (out.reduce((sum, k) => sum + 1 + (moves.get(k) ?? 0), 0) + (used.get(`${key}|${i}`) ?? 0));
        if (cost < pick.cost) pick = { i, x, y, box, out, cost };
      });
      if (pick.cost === Infinity) continue;
      used.set(`${key}|${pick.i}`, (used.get(`${key}|${pick.i}`) ?? 0) + 1);
      for (const k of pick.out) now.delete(k);
      queue.push(...pick.out.filter((k) => wanted.has(k)));
      now.set(key, { item: q.item, x: pick.x, y: pick.y, box: pick.box, once: key });
      moves.set(key, (moves.get(key) ?? 0) + 1);
    }
    const spare = [...wanted]
      .filter(([key, { q }]) => [...wanted].some(([k, o]) => k !== key && o.q.item.text === q.item.text))
      // The fewest places to go = the tightest field.
      .sort((a, b) => a[1].spots.length - b[1].spots.length)[0];
    if (!spare || [...wanted.keys()].every((key) => now.has(key))) return [...rest, ...now.values()];
    wanted.delete(spare[0]);
  }
}

const biggest = (a: Area) => a.anchors[0]?.area ?? 0;
const smallest = (a: Area) => Math.min(...a.anchors.map((p) => p.area));

export function layoutLabels(input: LabelInput): PlacedName[] {
  const { scene, view, width, height, measure, floorOf, zones, sign, picked, pointed, edited, covered } = input;
  const screen = ([x, y]: Pt): Pt => [x * view.s + view.tx, y * view.s + view.ty];
  const onScreen = (home: Spot["home"]) => (x: number, y: number) => home((x - view.tx) / view.s, (y - view.ty) / view.s);
  const size = { big: width < 640 ? 17 : 21, ...LABEL_PX };

  type Request = LabelRequest<LabelText>;
  const request = (item: LabelText, p: Pt, extra: Partial<Request> = {}): Request => {
    const [x, y] = screen(p);
    return { item, x, y, w: measure(item.sub ? `${item.text} ${item.sub}` : item.text, item.px, item.weight) + 8, h: item.px + 6, ...extra };
  };
  const plate = (text: string, sub: string, kind: NonNullable<LabelText["plate"]>, p: Pt, once: string, spots: (q: Request) => Pt[]): Request => {
    const q = request({ text, sub, px: LABEL_PX.small, weight: 700, plate: kind }, p, { must: true, once });
    q.w += 2;
    q.h -= 2;
    return { ...q, spots: () => spots(q) };
  };

  /** What is always written: the sign, what is picked or edited. */
  const first: Request[] = [];
  /** Names of the positions, always written too, and the other names where there is room. */
  const positions: Request[] = [];
  const names: Request[] = [];
  if (sign) {
    // First, so no name lands on it.
    const item: LabelText = { text: sign.text, sub: "", px: LABEL_PX.plain, weight: 600, quiet: true };
    first.push(request(item, [sign.at[0] + (measure(item.text, item.px, 600) / 2 + 6) / view.s, sign.at[1]], { must: true }));
  }

  /** The name of what is picked, pointed at or edited: on its own ground, else on a plate. Always written. */
  const named = (name: string, spot: Spot, once: string): Request[] => {
    const parts = scene?.groups.filter((a) => a.label === name) ?? [];
    const sites = scene && parts.length > 0 ? sitesOf(parts, ownerIdAt(scene.regions, spot.x, spot.y)) : "";
    const p: Pt = [spot.x, spot.y];
    const styles = groupLabels(sites).filter((s) => parts.length > 0 || once === "edited" || s.size !== "big");
    const box: Box = [...screen([spot.box[0], spot.box[1]]), ...screen([spot.box[2], spot.box[3]])];
    return [
      ...styles.map((s) => request({ text: name, sub: s.sub, px: size[s.size], weight: 700 }, p, { home: onScreen(spot.home), once })),
      ...(spot.field ? [plate(name, sites, "picked", p, once, (q) => plateSpots(spot.field!, view, [q.x, q.y], q.w, q.h, width, height))] : []),
      plate(name, sites, "picked", p, once, (q) => besideSpots(box, q.w, q.h).filter(([x, y]) => x > q.w / 2 && y > q.h / 2 && x < width - q.w / 2 && y < height - q.h / 2)),
    ];
  };
  if (picked) first.push(...picked.spots.flatMap((spot, i) => named(picked.name, spot, `picked:${i}`)));
  // The edited name is large where it leaves the corners free, else beside the zone.
  if (edited?.name) first.push(...named(edited.name, edited.spot, "edited"));

  /** The picked name is already written on this ground. */
  const isPicked = (label: string, p: { x: number; y: number }) => picked?.name === label && picked.spots.some((s) => p.x >= s.box[0] && p.x <= s.box[2] && p.y >= s.box[1] && p.y <= s.box[3]);
  if (scene) {
    const groups = new Set(scene.groups.map((g) => g.label));
    /** "Rampa A" as written for the lane Rampa to A: a zone called the same is not written again. */
    const lanes = new Set<string>();
    // The small ones first: a big area has room to move its name out of their way.
    for (const label of new Set([...scene.groups].sort((a, b) => smallest(a) - smallest(b) || (a.label < b.label ? -1 : 1)).map((a) => a.label))) {
      if (label === edited?.name) continue;
      const parts = scene.groups.filter((a) => a.label === label);
      // "Con" is written on Con itself, not on the Jungle that plays with it: that field has a name of its own.
      const area = scene.names.find((n) => n.label === label && n.anchors.length > 0) ?? parts[0];
      const field = fieldOf(scene.regions, area.ids);
      area.anchors.forEach((a, i) => {
        if (isPicked(label, a)) return;
        const p: Pt = [a.x, a.y];
        const once = `group:${label}:${i}`;
        const sites = sitesOf(parts, ownerIdAt(scene.regions, a.x, a.y));
        if (sites) lanes.add(`${label} ${sites}`);
        for (const s of groupLabels(sites)) positions.push(request({ text: label, sub: s.sub, px: size[s.size], weight: 700 }, p, { home: onScreen(field.on), once }));
        // Always named once on each floor, more often only where there is room.
        if (area.anchors.findIndex((o) => floorOf([o.x, o.y]) === floorOf(p)) === i)
          positions.push(plate(label, sites, "field", p, once, (q) => plateSpots(field, view, [q.x, q.y], q.w, q.h, width, height)));
      });
    }
    // Zones, drawn or suggested, come before the game's names: accepting a suggestion never changes what is written.
    const rank = (a: Area) => (zones.has(a.label) ? 1 : 0);
    for (const a of [...scene.names].sort((p, q) => rank(q) - rank(p) || biggest(q) - biggest(p) || (p.label < q.label ? -1 : 1))) {
      if (groups.has(a.label) || lanes.has(a.label) || a.label === edited?.name) continue;
      const zone = rank(a) > 0;
      const home = onScreen((x, y) => a.ids.has(ownerIdAt(scene.regions, x, y)));
      a.anchors.forEach((spot, i) => {
        if (isPicked(a.label, spot)) return;
        const write = (px: number, must: boolean) => names.push(request({ text: a.label, sub: "", px, weight: zone ? 700 : 600, quiet: !zone }, [spot.x, spot.y], { home, must, once: `name:${a.label}:${i}` }));
        write(LABEL_PX.plain, false);
        // With no room on its own ground a name is left out: it shows when picked or pointed at.
        write(LABEL_PX.small, zone);
      });
    }
  }
  const inFrame = (q: Request) => q.x >= 0 && q.y >= 0 && q.x <= width && q.y <= height;
  const corners = (edited?.corners ?? []).map(screen).map(([x, y]): Box => [x - 9, y - 9, x + 9, y + 9]);
  let placed = placeLabels([...first, ...positions], width, height, corners, covered);
  const done = new Set(placed.map((l) => l.once));
  const plates = positions.filter((q) => q.spots && inFrame(q));
  if (plates.some((q) => !done.has(q.once))) placed = makeRoom(placed, plates, covered);
  placed.push(...placeLabels(names, width, height, corners, [...covered, ...placed.map((l) => l.box)]));
  // Pointed at and not named yet: the other names stay where they are.
  pointed?.spots.forEach((spot, i) => {
    const [[x0, y0], [x1, y1]] = [screen([spot.box[0], spot.box[1]]), screen([spot.box[2], spot.box[3]])];
    if (placed.some((l) => l.item.text === pointed.name && overlaps(l.box, [x0 - 24, y0 - 24, x1 + 24, y1 + 24]))) return;
    const wanted = named(pointed.name, spot, `pointed:${i}`);
    const free = placeLabels(wanted, width, height, corners, [...covered, ...placed.map((l) => l.box)]);
    placed.push(...(free.length > 0 ? free : placeLabels(wanted, width, height, [], covered)));
  });
  return placed;
}
