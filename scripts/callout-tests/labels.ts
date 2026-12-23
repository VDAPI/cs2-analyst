/**
 * Names on the /callouts map, on the real radars, zones and callouts of the
 * game (scripts/fixtures/callout-cells.json: Mirage and Nuke as two demos gave
 * them), at the size of a phone and of a desktop. Part of `npm run test:callouts`.
 */
import sharp from "sharp";
import cellData from "../fixtures/callout-cells.json";
import { besideSpots, groupLabels, LABEL_PX, layoutLabels, type LabelInput, type PlacedName } from "@/components/maps/callout-labels";
import { floorsOf, groundedOwners, makeGameLayer, makeScene, ownerIdAt, SIZE, spotsOf, walkable, zoneRegions, type FloorMasks, type GameLayer, type Lit, type Scene } from "@/components/maps/callout-scene";
import { calloutRows, namesWithoutField } from "@/components/maps/callout-rows";
import type { CalloutPlace, CalloutSide } from "@/components/maps/callout-types";
import { humanizePlace, PLACE_CELL } from "@/lib/analysis/places";
import { makePlane, worldToZoneCanvas, zoneCanvasToWorld, zoneRadar, type Plane } from "@/lib/canvas/zone-radar";
import { nearestOwner, overlaps, type Regions } from "@/lib/canvas/zone-regions";
import { applyOverrides, placeRole, registerMapLanes, shortPlace } from "@/lib/team/map-lanes";
import { openProposals } from "@/lib/team/zone-proposals";
import type { Zone } from "@/lib/team/zones";
import { ACTIVE_DUTY_MAPS, MAP_CONFIGS } from "@/lib/utils/maps";

type Check = (label: string, ok: boolean) => void;

/** Advance widths of Chakra Petch 700, in 1/100 em (read from the browser). */
const WIDTHS: Record<string, number> = { " ": 27, "(": 35, ")": 35, "+": 56, "-": 43, "▼": 99, "→": 100, A: 65, B: 67, C: 65, D: 69, E: 61, F: 58, G: 68, H: 70, I: 28, J: 58, K: 65, L: 56, M: 80, N: 70, O: 70, P: 65, Q: 70, R: 67, S: 64, T: 58, U: 70, V: 65, W: 88, X: 65, Y: 63, Z: 59, a: 57, b: 60, c: 56, d: 60, e: 58, f: 40, g: 60, h: 59, i: 27, j: 29, k: 57, l: 26, m: 86, n: 59, o: 59, p: 60, q: 59, r: 41, s: 54, t: 41, u: 59, v: 51, w: 73, x: 53, y: 59, z: 50 };
const measure = (text: string, px: number) => [...text].reduce((sum, c) => sum + (WIDTHS[c] ?? 60), 0) * (px / 100);

/** The map's frame on /callouts at 1280 × 800 and 360 × 780. */
const FRAMES = [
  { name: "1280", width: 700, height: 627 },
  { name: "360", width: 360, height: 0 },
] as const;
const PAD = 12;

type Cells = Record<string, { places: string[]; cells: number[][] }>;

interface World {
  map: string;
  plane: Plane;
  floors: FloorMasks;
  layer: GameLayer;
  /** What the page gives for these drawn zones. */
  places: (zones: Zone[]) => CalloutPlace[];
}

async function loadWorld(map: string): Promise<World> {
  const { config, mode, lowerBelow } = zoneRadar(map, "");
  const level = mode === "switch" ? "upper" : "";
  const plane = makePlane(worldToZoneCanvas(config), zoneCanvasToWorld(config), mode, level, lowerBelow);
  const alpha = await sharp(`public${config.radarImage}`).resize(SIZE, SIZE, { fit: "fill" }).extractChannel("alpha").raw().toBuffer();
  const floors = floorsOf(walkable({ n: SIZE, data: Uint8Array.from(alpha, (v) => (v > 110 ? 1 : 0)) }), plane);
  const { places: raws, cells } = (cellData as Cells)[map] ?? { places: [], cells: [] };
  const levelOf = (low: number) => (lowerBelow == null ? "" : low ? "lower" : "upper");
  const places = (zones: Zone[]) => {
    registerMapLanes("labels", applyOverrides(map, [], zones));
    return raws.map((raw, i): CalloutPlace => {
      const on = new Set(cells.filter((c) => c[2] === i).map((c) => levelOf(c[4])));
      const human = humanizePlace(raw);
      return { raw, human, short: shortPlace("labels", human), ...placeRole("labels", human, on.size === 1 ? [...on][0] : undefined), edited: false };
    });
  };
  const points = cells.map(([cx, cy, place, count, low]) => ({ x: (cx + 0.5) * PLACE_CELL, y: (cy + 0.5) * PLACE_CELL, place: raws[place], count, level: levelOf(low) }));
  return { map, plane, floors, layer: makeGameLayer(points, places([]), PLACE_CELL, plane, floors), places };
}

function viewOf({ floors }: World, frame: (typeof FRAMES)[number]) {
  const [x0, y0, x1, y1] = floors.box;
  const { width } = frame;
  // On a phone the frame has the map's own shape.
  const height = frame.height || Math.round(((width - 2 * PAD) * (y1 - y0)) / (x1 - x0)) + 2 * PAD;
  const s = Math.min((width - 2 * PAD) / (x1 - x0), (height - 2 * PAD) / (y1 - y0));
  return { width, height, view: { s, tx: (width - (x1 - x0) * s) / 2 - x0 * s, ty: (height - (y1 - y0) * s) / 2 - y0 * s } };
}

interface Drawn {
  scene: Scene;
  names: PlacedName[];
  input: LabelInput;
}

/** `drawn` and `offered` zones on the map, as `CalloutMap` puts them together. */
const sceneOf = (world: World, side: CalloutSide, drawn: Zone[], offered: Zone[]) => ({
  scene: makeScene(world.layer, world.places(drawn), [...drawn, ...offered], world.plane, side, null),
  zones: new Set([...drawn, ...offered].map((z) => z.name)),
});

function draw(world: World, frame: (typeof FRAMES)[number], { scene, zones }: ReturnType<typeof sceneOf>, picked: Lit | null = null): Drawn {
  const { plane } = world;
  const { width, height, view } = viewOf(world, frame);
  const lower = MAP_CONFIGS[world.map].lower?.box;
  const input: LabelInput = {
    scene,
    view,
    width,
    height,
    measure,
    floorOf: (p) => plane.toWorld(p).level,
    zones,
    sign: lower && plane.mode === "side" ? { text: "▼ Dół", at: [lower.x + lower.w * 0.62, lower.y + 12] } : null,
    picked,
    pointed: null,
    edited: null,
    covered: [[width - 56, height - 56, width, height]],
  };
  return { scene, input, names: layoutLabels(input) };
}

/** Owners whose name this is: the field with that name, or the whole position when none has it. */
function fieldsOf(scene: Scene, text: string): Set<number> {
  const named = scene.names.filter((n) => n.label === text && n.anchors.length > 0);
  return new Set((named.length > 0 ? named : scene.groups.filter((g) => g.label === text)).flatMap((a) => [...a.ids]));
}

/** Distance in screen pixels from a point to the nearest cell that `is` one we look for; Infinity when farther than `REACH`. */
const REACH = 60;
function distance({ n, own }: Regions, view: LabelInput["view"], x: number, y: number, is: (id: number) => boolean): number {
  const k = (SIZE / n) * view.s;
  const [cx, cy, r] = [(x - view.tx) / k, (y - view.ty) / k, REACH / k];
  let best = Infinity;
  for (let j = Math.max(0, Math.floor(cy - r)); j < Math.min(n, cy + r); j++)
    for (let i = Math.max(0, Math.floor(cx - r)); i < Math.min(n, cx + r); i++) {
      const id = own[j * n + i];
      if (id >= 0 && is(id)) best = Math.min(best, Math.hypot(i + 0.5 - cx, j + 0.5 - cy) * k);
    }
  return best;
}

const written = (d: Drawn) => d.names.map((l) => `${l.item.text}${l.item.sub && ` ${l.item.sub}`}@${Math.round(l.x)},${Math.round(l.y)}/${l.item.px}`).sort();

export async function checkLabels(check: Check) {
  // The scene also keeps outlines for the canvas; here nobody draws them.
  class NoPath {
    moveTo() {}
    lineTo() {}
    closePath() {}
  }
  (globalThis as { Path2D?: unknown }).Path2D ??= NoPath;

  check("a lane's label always names its bombsite, however small", groupLabels("A").every((l) => l.sub.endsWith("A")) && groupLabels("").every((l) => l.sub === "") && groupLabels("A").at(-1)?.size === "small");
  check("no name is smaller than 12 px", Math.min(...Object.values(LABEL_PX)) >= 12);
  const box: [number, number, number, number] = [100, 100, 110, 108];
  check("next to a shape means off it", besideSpots(box, 60, 16).every(([x, y]) => !overlaps([x - 30, y - 8, x + 30, y + 8], box)));

  for (const map of ACTIVE_DUTY_MAPS) {
    const world = await loadWorld(map);
    const offered = openProposals(map, []).ready.map((p): Zone => ({ ...p, id: `proposal:${p.id}` }));
    if (offered.length === 0) continue;
    const accepted = offered.map((z, i): Zone => ({ ...z, id: `zone${i}` }));
    for (const side of ["CT", "T"] as const) {
      const scenes = { propozycje: sceneOf(world, side, [], offered), przyjete: sceneOf(world, side, accepted, []), bez: sceneOf(world, side, [], []) };
      const shuffled = map === "de_nuke" ? sceneOf(world, side, [...accepted].reverse(), []) : null;
      for (const frame of FRAMES) {
        const where = `${map} ${side} ${frame.name}`;
        const states = { propozycje: draw(world, frame, scenes.propozycje), przyjete: draw(world, frame, scenes.przyjete), bez: draw(world, frame, scenes.bez) };
        const before = written(states.propozycje);
        check(`${where}: the preview writes the same names, in the same places, as after accepting (${before.length})`, before.join() === written(states.przyjete).join());
        if (shuffled) check(`${where}: …whatever order the zones come from the database in`, before.join() === written(draw(world, frame, shuffled)).join());
        for (const [state, d] of Object.entries(states)) {
          if (state === "przyjete") continue;
          const { scene, names, input } = d;
          const at = `${where} ${state}`;
          check(`${at}: names never cover each other`, names.every((a, i) => names.every((b, j) => i === j || !overlaps(a.box, b.box))));
          check(`${at}: names stay in the frame, 12 px or more`, names.every(({ box: b, item }) => item.px >= 12 && b[0] >= 0 && b[1] >= 0 && b[2] <= input.width && b[3] <= input.height));
          const lost = [...new Set(scene.groups.map((g) => g.label))].filter((label) => !names.some((l) => l.item.text === label));
          check(`${at}: every position has its name ${lost.join()}`, lost.length === 0);
          // The heart of it: a name reads as the field it is nearest to.
          const astray: string[] = [];
          for (const { item, x, y, box: b } of names) {
            if (item.text.startsWith("▼")) continue;
            const ids = fieldsOf(scene, item.text);
            const own = distance(scene.regions, input.view, x, y, (id) => ids.has(id));
            const other = distance(scene.regions, input.view, x, y, (id) => !ids.has(id));
            const reach = item.plate ? Math.max((b[2] - b[0]) / 2, (b[3] - b[1]) / 2) + 2 : 1;
            if (own > other || own > reach) astray.push(`${item.text} (${own.toFixed(0)} / ${other.toFixed(0)} px)`);
          }
          check(`${at}: every name is nearer to its own field than to any other ${astray.join()}`, astray.length === 0);
        }
      }
    }
  }

  const mirage = await loadWorld("de_mirage");
  const zones = openProposals("de_mirage", []).ready.map((p, i): Zone => ({ ...p, id: `zone${i}` }));
  const ct = sceneOf(mirage, "CT", zones, []);
  const desktop = draw(mirage, FRAMES[0], ct);
  const window = desktop.names.find((l) => l.item.text === "Window");
  const s = desktop.input.view;
  const under = window && desktop.scene.owners[ownerIdAt(desktop.scene.regions, (window.x - s.tx) / s.s, (window.y - s.ty) / s.s)];
  check("Mirage: Window isn't written on Under Window or Mid", !!window && !(under?.kind === "zone" && ["Under Window", "Mid"].includes(under.zone.name)));
  const near = nearestOwner(desktop.scene.regions);
  check("the nearest field of a cell on a field is that field", desktop.scene.regions.own.every((id, i) => id < 0 || near[i] === id) && near.every((id) => id >= 0));

  // A picked name is always written, on its field or on a plate touching it.
  const silent: string[] = [];
  for (const id of groundedOwners(desktop.scene.regions)) {
    const owner = desktop.scene.owners[id];
    if (owner.kind === "draft") continue;
    const name = owner.kind === "zone" ? owner.zone.name : owner.place.short;
    const lit: Lit = { name, paths: [], rest: [], spots: spotsOf(desktop.scene.regions, new Set([id])) };
    for (const frame of FRAMES) {
      const { names } = draw(mirage, frame, ct, lit);
      if (!names.some((l) => l.item.text === name)) silent.push(`${name} ${frame.name}`);
    }
  }
  check(`a picked name is always written ${silent.join()}`, silent.length === 0);

  // Nuke after "accept all": names lying whole under other places stay within reach at the end of the list.
  const nuke = await loadWorld("de_nuke");
  const nukeZones = openProposals("de_nuke", []).ready.map((p, i): Zone => ({ ...p, id: `zone${i}` }));
  const places = nuke.places(nukeZones);
  const regions = zoneRegions(nuke.layer, nukeZones.map((z, i) => ({ ...z, id: places.length + i })), nuke.plane);
  const grounded = groundedOwners(regions);
  const rows = calloutRows(nukeZones, places.filter((_, i) => grounded.has(i)));
  const rest = namesWithoutField(rows, places).map((p) => p.short);
  check(`Nuke: names without a field are listed apart, once, and no name is lost (${rest.join(", ")})`, ["Heaven", "Roof", "Catwalk", "Crane"].every((n) => rest.includes(n)) && new Set(rest).size === rest.length && places.every((p) => rest.includes(p.short) || rows.some((r) => r.name === p.short)));
}
