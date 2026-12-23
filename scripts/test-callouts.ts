/**
 * Regression test for the callout zone editor (/callouts): npm run test:callouts
 *
 * 1. Mask ↔ polygon: painting, erasing, the biggest piece, holes, at most 64
 *    corners, untouched corners keep their exact coordinates.
 * 2. Walls: paint stays on the floor and doesn't leak behind a wall.
 * 3. A click picks the zone the analysis uses (smallest first).
 * 4. placeKey keeps letters of every alphabet, ASCII keys unchanged.
 * 5. Proposals: colliding ones are cut or skipped, existing zones stay
 *    byte-for-byte the same and keep 100% of the positions they had. Nothing is
 *    proposed where two places lie one above the other. Mirage uses the names of
 *    the table in map-lanes.ts.
 * 6. Areas and labels: no covered labels, a name stays in its own area, game
 *    names give way to zones.
 *    The list: one row per name, only names with ground.
 * 7. Roles: one name on two floors keeps both meanings, whatever order the rows
 *    come in; Nuke's own table; which lane a route took.
 * 9. Names on the real maps (callout-tests/labels.ts): on their own field, or
 *    on a plate nearest to it, the same before and after accepting proposals.
 *
 * No database, browser or demo needed.
 */
import sharp from "sharp";
import {
  emptyMask,
  fillSlits,
  fillSmallGaps,
  handleAt,
  isSimple,
  labelPoint,
  largestPiece,
  maskArea,
  maskToPolygon,
  MAX_CORNERS,
  polygonMask,
  simplifyOutline,
  stamp,
  stampLine,
  traceOutline,
  withoutWhiskers,
  type Mask,
  type Pt,
} from "@/lib/canvas/zone-mask";
import { gameRegions, groupAnchors, groupLoops, overlaps, placeLabels, regionMask, withZoneRegions, type Box } from "@/lib/canvas/zone-regions";
import { floorModeOf, makePlane, zoneRadar } from "@/lib/canvas/zone-radar";
import { groundedOwners, makeFloors, ownerIdAt, SIZE, sitesOf, spotsOf } from "@/components/maps/callout-scene";
import { calloutRows, laneText } from "@/components/maps/callout-rows";
import type { CalloutPlace } from "@/components/maps/callout-types";
import { floorLabelAt, makeCanvasToWorld, makeWorldToCanvas } from "@/lib/canvas/radar";
import { applyOverrides, ctSpotOf, laneOf, mapLanes, placeKey, placeRole, registerMapLanes, shortPlace, type ZoneOverride } from "@/lib/team/map-lanes";
import { acceptedRows, acceptSchema, clipToZones, openProposals, overlapShare, parseProposals, shareGround, splitProposals, undoSchema, undoWhere, zoneProposals, type ZoneProposal } from "@/lib/team/zone-proposals";
import { insidePolygon, mergeTeamZones, withZones, zoneArea, zoneAt, zoneErrorCode, type Zone } from "@/lib/team/zones";
import { zoneFields } from "@/lib/team/zone-schema";
import { z } from "zod";
import { checkLabels } from "./callout-tests/labels";
import { pluralForm } from "@/lib/i18n/format";
import { MAP_CONFIGS, radarConfigFor } from "@/lib/utils/maps";

const checks: Array<[string, boolean]> = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const points = (m: Mask, prior?: Pt[]) => maskToPolygon(m, prior)?.corners.map((c) => c.p) ?? [];
/** Share of cells where the polygon and the mask agree (IoU). */
const iou = (m: Mask, pts: Pt[]) => {
  const p = polygonMask(pts, m.n);
  let and = 0;
  let or = 0;
  for (let i = 0; i < m.data.length; i++) {
    and += m.data[i] & p.data[i];
    or += m.data[i] | p.data[i];
  }
  return and / or;
};

// ─── 1. Mask ↔ polygon ───────────────────────────────────
{
  const N = 256;
  const square: Pt[] = [[40, 40], [120, 40], [120, 120], [40, 120]];
  const m = polygonMask(square, N);
  check("square: 80×80 cells", maskArea(m) === 6400);
  check("square → mask → the same 4 corners", JSON.stringify(points(m).sort()) === JSON.stringify([...square].sort()));
  const slanted: Pt[] = [[30.5, 20.25], [200.75, 60.5], [150.1, 190.9], [55.3, 140.6]];
  const back = maskToPolygon(polygonMask(slanted, N), slanted)!;
  check("slanted polygon comes back with its exact corners", back.corners.length === 4 && back.corners.every((c) => c.prior >= 0 && c.p === slanted[c.prior]));

  const disc = emptyMask(N);
  stamp(disc, 128, 128, 40, 1);
  const round = points(disc);
  check("round brush: a simple polygon close to the paint", round.length >= 8 && round.length <= MAX_CORNERS && isSimple(round) && iou(disc, round) > 0.95);

  // Paint on the right edge: the left corners must not move, even after many strokes.
  let shape: Pt[] = slanted;
  for (let k = 0; k < 30; k++) {
    const work = polygonMask(shape, N);
    stamp(work, 170 + (k % 5), 120 + (k % 7), 24, 1);
    shape = points(work, shape);
  }
  check("30 strokes on one side leave the other corners exactly in place", [slanted[0], slanted[3]].every((p) => shape.some((q) => q[0] === p[0] && q[1] === p[1])));
  check("painting only adds ground", zoneArea(shape) > zoneArea(slanted) && [...Array(50).keys()].every((i) => !insidePolygon(60 + i * 2, 100, slanted) || insidePolygon(60 + i * 2, 100, shape)));

  const erased = polygonMask(square, N);
  stampLine(erased, [120, 30], [120, 130], 12, 0);
  const smaller = points(erased, square);
  check("the eraser makes the zone smaller", Math.abs(zoneArea(smaller) - 68 * 80) < 60 && smaller.some((p) => p[0] === 40 && p[1] === 40));

  const cut = polygonMask([[20, 100], [220, 100], [220, 130], [20, 130]], N);
  stampLine(cut, [80, 80], [80, 150], 6, 0);
  const cutPiece = largestPiece(cut);
  check("erasing through a zone keeps the bigger part and reports the rest", points(cut).every((p) => p[0] >= 84) && cutPiece.dropped > 1000);

  const ring = emptyMask(N);
  stamp(ring, 128, 128, 60, 1);
  stamp(ring, 128, 128, 20, 0);
  check("a hole is filled: the polygon has no holes", insidePolygon(128, 128, points(ring)));
  const all = polygonMask(square, N);
  stamp(all, 80, 80, 100, 0);
  check("erasing everything gives no polygon", maskToPolygon(all) === null && maskToPolygon(emptyMask(N)) === null);

  const comb = emptyMask(N);
  for (let i = 0; i < 40; i++) for (let y = 40; y < 40 + (i % 2 ? 60 : 20); y++) for (let x = 0; x < 6; x++) comb.data[y * N + 5 + i * 6 + x] = 1;
  const many = points(comb);
  check("a jagged shape is cut to 64 corners without crossing itself", simplifyOutline(traceOutline(comb), [], 0.5, 9999).length > MAX_CORNERS && many.length === MAX_CORNERS && isSimple(many));
  const whisker = polygonMask([[40, 40], [120, 40], [120, 120], [40, 120]], N);
  for (let x = 120; x < 160; x++) for (let y = 40; y < 44; y++) whisker.data[y * N + x] = 1;
  const thin = polygonMask([[40, 40], [200, 40], [200, 46], [40, 46]], N);
  check("a sliver along a wall is cut off, a narrow zone stays", points(withoutWhiskers(whisker, 5)).length === 4 && maskArea(withoutWhiskers(whisker, 5)) === 6400 && withoutWhiskers(thin, 5) === thin);
  const touching = emptyMask(N);
  for (const [x0, y0] of [[10, 10], [20, 20]]) for (let y = 0; y < 10; y++) for (let x = 0; x < 10; x++) touching.data[(y0 + y) * N + x0 + x] = 1;
  check("squares touching at a corner are two pieces", largestPiece(touching).dropped === 100);
  const edge = emptyMask(N);
  stamp(edge, 0, 0, 30, 1);
  stamp(edge, N, N, 20, 1);
  check("painting over the picture's edge is safe", points(edge).every(([x, y]) => x >= 0 && y >= 0 && x <= N && y <= N));

  check("crossed edges are noticed", !isSimple([[0, 0], [10, 10], [10, 0], [0, 10]]) && isSimple(square));
  const corner: Pt[] = [[0, 0], [100, 0], [100, 20], [20, 20], [20, 100], [0, 100]];
  check("a name sits inside an L-shaped zone", insidePolygon(...labelPoint(corner), corner));
  check("handles: corner, edge middle, nothing", handleAt(square, 43, 41, 10)?.kind === "corner" && handleAt(square, 81, 41, 10)?.kind === "edge" && handleAt(square, 80, 80, 10) === null);
}

// ─── 2. Walls ────────────────────────────────────────────
{
  const N = 200;
  // Two rooms with a wall (x 95–105) and a door at the bottom.
  const floor = emptyMask(N);
  for (let y = 20; y < 180; y++) for (let x = 20; x < 180; x++) if (x < 95 || x >= 105 || y >= 150) floor.data[y * N + x] = 1;
  const m = emptyMask(N);
  stamp(m, 85, 80, 30, 1, floor);
  check("paint stays on the floor", m.data.every((v, i) => !v || floor.data[i] === 1));
  check("a wide brush doesn't leak behind the wall", maskArea(m) > 1000 && !m.data.some((v, i) => v && i % N >= 95));
  const free = emptyMask(N);
  stamp(free, 85, 80, 30, 1);
  check("walls off: the whole brush paints", free.data[80 * N + 110] === 1);
  const onWall = emptyMask(N);
  stamp(onWall, 97, 80, 10, 1, floor);
  check("a finger on the wall paints the nearer room", maskArea(onWall) > 0 && !onWall.data.some((v, i) => v && i % N >= 105));
  const crate = polygonMask([[20, 20], [180, 20], [180, 180], [20, 180]], N);
  stamp(crate, 60, 60, 6, 0);
  stamp(crate, 130, 130, 30, 0);
  const noCrate = fillSmallGaps(crate, 420);
  check("a crate is floor, a real gap stays", noCrate.data[60 * N + 60] === 1 && noCrate.data[130 * N + 130] === 0 && noCrate.data[5 * N + 5] === 0);
  const slit = polygonMask([[20, 20], [180, 20], [180, 180], [20, 180]], N);
  for (let y = 100; y < 180; y++) for (let x = 60; x < 65; x++) slit.data[y * N + x] = 0;
  for (let y = 100; y < 180; y++) for (let x = 120; x < 140; x++) slit.data[y * N + x] = 0;
  const partly = { n: N, data: slit.data.slice() };
  fillSlits(partly, emptyMask(N));
  fillSlits(slit, polygonMask([[0, 0], [N, 0], [N, N], [0, N]], N));
  check("a slit under the brush closes, a wide wall and slits elsewhere stay", slit.data[150 * N + 62] === 1 && slit.data[150 * N + 130] === 0 && partly.data[150 * N + 62] === 0);
  const door = emptyMask(N);
  stampLine(door, [70, 165], [130, 165], 12, 1, floor);
  check("through a door both rooms join", largestPiece(door).dropped === 0 && door.data[165 * N + 130] === 1);
  const sloppy: Pt[] = [[60, 60], [110, 60], [110, 100], [60, 100]];
  const kept = polygonMask(sloppy, N);
  stamp(kept, 50, 80, 15, 1, floor);
  check("an old zone over a wall isn't trimmed by painting", sloppy.slice(1, 3).every((p) => points(kept, sloppy).some((q) => q[0] === p[0] && q[1] === p[1])));
}

// ─── 3. Click = analysis ─────────────────────────────────
const zone = (id: string, name: string, x: number, y: number, s: number, extra: Partial<Zone> = {}): Zone => ({
  id,
  name,
  points: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]],
  ctSpot: "",
  laneA: "",
  laneB: "",
  level: "",
  ...extra,
});
{
  const zones = [zone("big", "A", 0, 0, 1000), zone("small", "Ninja", 100, 100, 100)];
  check("a click picks the smallest zone", zoneAt(zones, 150, 150, "")?.name === "Ninja" && zoneAt(zones, 500, 500, "")?.name === "A" && zoneAt(zones, 5000, 0, "") === null);
  const name = withZones(zones, () => null);
  let same = true;
  for (let x = 5; x < 1100; x += 31) for (let y = 5; y < 1100; y += 31) if ((zoneAt(zones, x, y, "")?.name ?? null) !== name({ x, y, z: 0 })) same = false;
  check("click and analysis agree everywhere", same);
  const floors = [zone("u", "Heaven", 0, 0, 100, { level: "upper" }), zone("l", "Ramp", 0, 0, 200, { level: "lower" })];
  check("click: only zones of the floor shown", zoneAt(floors, 50, 50, "upper")?.name === "Heaven" && zoneAt(floors, 50, 50, "lower")?.name === "Ramp");
}

// ─── 4. Names ────────────────────────────────────────────
{
  const old = (p: string) => p.toLowerCase().replace(/[^a-z0-9]/g, "");
  const ascii = ["Palace Interior", "Top of Mid", "TopofMid", "Bombsite A", "CT Spawn", "B (Van)", "Apps (T)", "Rampa A", "Snipers Nest", "Side Hall 2", "T-Ramp"];
  check("ASCII names keep the same key", ascii.every((p) => placeKey(p) === old(p)));
  check("Cyrillic names have their own keys", placeKey("Окно") === "окно" && placeKey("Окно") !== placeKey("Кухня"));
  check("Polish letters stay, in either Unicode form", placeKey("Łącznik") === "łącznik" && placeKey("Ła\u0328cznik") === placeKey("Łącznik"));
  const issues = (body: unknown) => z.object(zoneFields).safeParse(body).error?.issues ?? [];
  const good = { name: "Con", points: [[0, 0], [1, 0], [1, 1]], ctSpot: "", laneA: "", laneB: "" };
  check("error codes: corners, name, other", zoneErrorCode(issues({ ...good, points: Array.from({ length: 65 }, (_, i) => [i, i]) })) === "corners" && zoneErrorCode(issues({ ...good, name: " " })) === "name" && zoneErrorCode(issues({ ...good, ctSpot: 4 })) === "invalid");
}

// ─── 5. Proposals ────────────────────────────────────────
{
  const proposal = (id: number, name: string, x: number, y: number, s: number, level: ZoneProposal["level"] = ""): ZoneProposal => ({ ...zone("", name, x, y, s), level, id });
  const mine = [zone("o1", "A Site", 0, 0, 1000, { ctSpot: "A" }), zone("o2", "Окно", 3000, 0, 300), zone("o3", "Ninja", 5000, 0, 100)];
  const frozen = JSON.stringify(mine);
  const list = [
    proposal(0, "Triple", 400, 400, 100), // inside the owner's zone
    proposal(1, "a site", 8000, 0, 200), // the name is taken
    proposal(2, "Ramp", 950, 200, 1000), // 5% of it: neighbours drawn a bit over the border
    proposal(3, "Short", 850, 0, 1000), // 15%
    proposal(4, "Market", 9000, 9000, 300),
    proposal(5, "Pillar", 4900, -100, 400), // swallows a small zone of the owner
    proposal(6, "Окно", 3000, 2000, 300),
  ];
  const { ready, skipped } = splitProposals(list, mine);
  check("ready: only proposals clear of the drawn zones", ready.map((p) => p.name).join() === "Ramp,Market");
  check("skipped: with the reason and the zone in the way", skipped.map((s) => `${s.proposal.name}:${s.reason}:${s.zone}`).join() === "Triple:overlap:A Site,a site:name:A Site,Short:overlap:A Site,Pillar:overlap:Ninja,Окно:name:Окно");
  check("overlap share is measured on the smaller zone", Math.abs(overlapShare(list[2], mine[0]) - 0.04) < 0.02 && overlapShare(list[0], mine[0]) === 1 && overlapShare(list[5], mine[2]) === 1);
  check("another floor doesn't collide", overlapShare(proposal(9, "x", 0, 0, 100, "lower"), zone("u", "y", 0, 0, 100, { level: "upper" })) === 0);

  const after = [...mine, ...ready.map((p, i) => ({ ...p, id: `new${i}` }))];
  check("accepting leaves the drawn zones byte-for-byte the same", JSON.stringify(after.slice(0, mine.length)) === frozen && JSON.stringify(mine) === frozen);
  const before = withZones(mine, () => null);
  const now = withZones(after, () => null);
  for (const o of mine) {
    let total = 0;
    let kept = 0;
    const [x0, y0] = o.points[0];
    const s = o.points[1][0] - x0;
    for (let i = 0; i < 60; i++)
      for (let j = 0; j < 60; j++) {
        const p = { x: x0 + ((i + 0.5) / 60) * s, y: y0 + ((j + 0.5) / 60) * s, z: 0 };
        total++;
        if (now(p) === before(p)) kept++;
      }
    check(`"${o.name}" keeps its positions after "accept all" (${((100 * kept) / total).toFixed(1)}%)`, kept === total);
  }
  const ramp = ready[0];
  check("a proposal over the border is cut to it, the rest of it stays", JSON.stringify(ramp.points) !== JSON.stringify(list[2].points) && !shareGround(ramp, mine[0]) && zoneArea(ramp.points) > 930_000);
  check("a proposal clear of every zone is not changed", ready[1] === list[4] && clipToZones(list[4], mine) === list[4]);
  const nested = [proposal(0, "A", 0, 0, 1000), proposal(1, "Triple", 400, 400, 100)];
  const first = splitProposals(nested, [{ ...nested[0], id: "x" }]);
  check("an accepted proposal doesn't block the small one inside it", first.ready.map((p) => p.name).join() === "Triple" && first.skipped.length === 0);
  const everything = withZones([...mine, ...list.map((p, i) => ({ ...p, id: `all${i}` }))], () => null);
  check("(without the rule the small one would take the spot)", everything({ x: 450, y: 450, z: 0 }) === "Triple" && now({ x: 450, y: 450, z: 0 }) === "A Site");
  const again = splitProposals(list, after);
  check("accepted ones are not offered twice", again.ready.length === 0 && !again.skipped.some((s) => s.proposal.name === "Ramp" || s.proposal.name === "Market"));
  const team = mergeTeamZones(mine, []);
  check("a team's view of shared zones is skipped the same way", splitProposals(list, team).ready.length === 2);

  check("broken entries are dropped, the rest stay", parseProposals([{ name: "", points: [] }, { name: "Van", points: [[0, 0], [1, 0], [1, 1]] }, null]).map((p) => `${p.id}${p.name}${p.level}`).join() === "1Van" && parseProposals({}).length === 0);
  const under = zoneProposals("de_mirage").filter((p) => p.name === "Underpass");
  check("a name in two pieces is accepted whole, one with one piece alone", under.length === 2 && acceptedRows("de_mirage", [], under[1].id).length === 2 && acceptedRows("de_mirage", [], zoneProposals("de_mirage").find((p) => p.name === "Ladder")?.id ?? 0).length === 1);
  check("accepting an unknown or blocked one adds nothing", acceptedRows("de_mirage", [], 9999).length === 0 && acceptedRows("de_mirage", [zone("mine", under[0].name, 0, 0, 10)], under[0].id).length === 0);
  {
    // A team hid the shared Arches (or Ramp on one floor of Nuke): "accept all" doesn't undo the coach's decision.
    const shared = acceptedRows("de_mirage", []).map((row, i): Zone => ({ ...row, id: `s${i}` }));
    const arches = shared.find((s) => s.name === "Arches")!;
    const left = mergeTeamZones(shared, [{ ...arches, id: "t1", replacesZoneId: arches.id, hidden: true }]);
    const split = openProposals("de_mirage", left, [arches]);
    check("a zone the team hid isn't offered again", openProposals("de_mirage", left).ready.some((p) => p.name === "Arches") && ![...split.ready, ...split.skipped.map((s) => s.proposal)].some((p) => p.name === "Arches"));
    check("…and accepting everything, or just it, doesn't add it", acceptedRows("de_mirage", left, undefined, [arches]).length === 0 && acceptedRows("de_mirage", left, zoneProposals("de_mirage").find((p) => p.name === "Arches")!.id, [arches]).length === 0);
    const floors = openProposals("de_nuke", [], [{ name: "ramp", level: "lower" }]).ready.filter((p) => p.name === "Ramp").map((p) => p.level);
    check("hidden on one floor, the name is still offered on the other", floors.join() === "upper");
    const apart = [shared[0], zone("far", "Far", 90000, 90000, 100)];
    check("shapes far apart share nothing, whatever their floor", !shareGround(apart[0], apart[1]) && overlapShare(apart[0], apart[1]) === 0);
  }
  check("no file = no proposals", zoneProposals("de_nowhere").length === 0);
  check("accept body is strict", acceptSchema.safeParse({ map: "de_mirage" }).success && !acceptSchema.safeParse({ map: "de_mirage", points: [] }).success && !acceptSchema.safeParse({ map: "../x" }).success);
  const at = "2026-12-23T18:00:00.123Z";
  const undo = undoWhere({ map: "de_mirage", ids: ["a", "b"], at });
  check("undo removes only the accepted ids nobody changed since", undo.map === "de_mirage" && undo.id.in.join() === "a,b" && undo.updatedAt.toISOString() === at);
  check("undo body is strict: never without ids or the moment of accepting", undoSchema.safeParse({ map: "de_mirage", ids: ["a"], at }).success && [{ map: "de_mirage", ids: [], at }, { map: "de_mirage", at }, { map: "de_mirage", ids: ["a"] }, { map: "de_mirage", ids: ["a"], at, all: true }].every((b) => !undoSchema.safeParse(b).success));
  // Two places one above the other on one floor: a zone would swallow both, the game's names don't.
  const stacked: Record<string, Array<[string, number, number]>> = {
    de_nuke: [["Rafters over A", 640, -640], ["Heaven over Hell", 1150, -400]],
    de_mirage: [["Underpass tunnel under Short", -1010, 100], ["Balcony", 60, -2000]],
    de_dust2: [["Short over the CT passage", 370, 2250]],
    de_inferno: [["Bridge", -370, -120]],
    de_anubis: [["Bridge over the canal", -105, 180]],
    de_cache: [["Heaven", -330, -600]],
  };
  for (const [map, spots] of Object.entries(stacked))
    for (const [what, x, y] of spots) {
      const over = zoneProposals(map).filter((p) => p.level !== "lower" && insidePolygon(x, y, p.points));
      check(`${map}: nothing proposed at "${what}" ${over.map((p) => p.name).join()}`, zoneProposals(map).length > 0 && over.length === 0);
    }
  {
    const table = mapLanes("de_mirage")!;
    const list = zoneProposals("de_mirage");
    const names = new Set(Object.values(table.names));
    const role = (groups: Array<{ name: string }>, v: string) => !v || groups.some((g) => g.name === v);
    check("Mirage: proposals use the table's CT positions and T lanes", list.every((p) => role(table.ctSpots, p.ctSpot) && role(table.lanes.A, p.laneA) && role(table.lanes.B, p.laneB)));
    // The game's callout behind a name decides its position and lanes; the proposal of that name says the same.
    const wrong = list.filter((p) => {
      const keys = Object.keys(table.names).filter((k) => table.names[k] === p.name);
      if (keys.length === 0) return false;
      const of = (groups: Array<{ name: string; places: string[] }>) => groups.filter((g) => g.places.some((k) => keys.includes(k))).map((g) => g.name);
      const same = (groups: Array<{ name: string; places: string[] }>, v: string) => (of(groups).length === 0 ? !v : of(groups).includes(v));
      return !same(table.ctSpots, p.ctSpot) || !same(table.lanes.A, p.laneA) || !same(table.lanes.B, p.laneB);
    });
    check(`Mirage: a name from the table means the same in the proposals ${wrong.map((p) => p.name).join()}`, wrong.length === 0);
    check("Mirage: the table's names, not other words for them", ["Market", "Short", "Apps (T)", "Con", "Window", "CT Spawn", "Rampa A", "B (Van)"].every((n) => names.has(n) && list.some((p) => p.name === n)) && !list.some((p) => ["Kitchen", "Catwalk", "House", "Van", "Connector", "CT", "Rampa", "Door", "Alley"].includes(p.name)));
  }
  for (const map of Object.keys(MAP_CONFIGS)) {
    // Underpass is one tunnel seen at its two ends.
    const pieces = zoneProposals(map);
    const twice = pieces.filter((p, i) => pieces.some((q, j) => j < i && placeKey(q.name) === placeKey(p.name) && q.level === p.level)).map((p) => p.name);
    if (pieces.length) check(`${map}: one name is one place ${twice.join()}`, twice.length <= 1 && twice.every((n) => n === "Underpass"));
  }
  for (const map of Object.keys(MAP_CONFIGS)) {
    const p = zoneProposals(map);
    if (p.length === 0) continue;
    // Whatever somebody drew keeps all of its ground on the real map too: a square over every proposal in turn.
    const lost = p.filter((own) => {
      const [cx, cy] = labelPoint(own.points);
      const drawn = zone("own", "Moja", cx - 150, cy - 150, 300, { level: own.level });
      const all = withZones([drawn, ...acceptedRows(map, [drawn]).map((row, i) => ({ ...row, id: `p${i}` }))], () => null, map);
      const z = own.level === "lower" ? -10_000 : 10_000;
      for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) if (all({ x: cx - 146.25 + i * 7.5, y: cy - 146.25 + j * 7.5, z }) !== "Moja") return true;
      return false;
    });
    check(`${map}: a drawn zone keeps 100% of its ground next to accepted proposals ${lost.map((o) => o.name).join()}`, lost.length === 0);
    const c = MAP_CONFIGS[map];
    const inMap = p.every((x) => x.points.every(([px, py]) => px >= c.posX - 200 && px <= c.posX + 1024 * c.scale + 200 && py <= c.posY + 200 && py >= c.posY - 1024 * c.scale - 200));
    check(`${map}: ${p.length} proposals, inside the map, edges don't cross, levels only where there are two`, inMap && p.every((x) => isSimple(x.points) && (!x.level || !!c.lower)));
  }
}

// ─── 6. Areas and labels ─────────────────────────────────
{
  const N = 128;
  const cells = [20, 26, 32, 38].flatMap((x) => [30, 36].map((y) => ({ x, y, place: 0, count: 50 }))).concat([70, 76, 82].flatMap((x) => [30, 36].map((y) => ({ x, y, place: 1, count: 50 }))));
  const base = gameRegions(cells, 2, N, 6.4, null);
  check("game callouts become areas", base.own[33 * N + 29] === 0 && base.own[33 * N + 76] === 1 && base.own[100 * N + 100] === -1);
  const floor = emptyMask(N);
  for (let y = 0; y < 34; y++) for (let x = 0; x < N; x++) floor.data[y * N + x] = 1;
  check("areas stop at the wall", gameRegions(cells, 2, N, 6.4, floor).own.every((v, i) => v < 0 || i < 34 * N));
  const over = withZoneRegions(base, [{ id: 2, polygons: [[[10, 20], [60, 20], [60, 50], [10, 50]]] }, { id: 3, polygons: [[[20, 25], [30, 25], [30, 35], [20, 35]]] }], null);
  check("a zone covers the game's name, a smaller one covers it", over.own[45 * N + 50] === 2 && over.own[30 * N + 25] === 3 && base.own[30 * N + 25] === 0);
  const loops = groupLoops(over, new Set([2, 3]), null);
  check("a group has one outline", loops.length === 1);
  const anchor = groupAnchors(over, new Set([1]))[0];
  check("a label sits inside its area", over.own[anchor.y * N + anchor.x] === 1);
  const zoneFromGame = maskToPolygon(regionMask(base, 0, 256))!.corners;
  check("a game area turns into a zone of at most 64 corners", zoneFromGame.length >= 4 && zoneFromGame.length <= MAX_CORNERS && insidePolygon(58, 66, zoneFromGame.map((c) => c.p)));

  const labels = placeLabels(Array.from({ length: 30 }, (_, i) => ({ item: i, x: 100 + (i % 6) * 20, y: 100 + Math.floor(i / 6) * 9, w: 60, h: 16, must: i === 29 })), 360, 360, [[0, 0, 120, 120]]);
  const boxes = labels.map((l): Box => [l.x - 30, l.y - 8, l.x + 30, l.y + 8]);
  check("labels never cover each other", labels.length > 3 && boxes.every((a, i) => boxes.every((b, j) => i === j || !overlaps(a, b))));
  const edgeLabel = placeLabels([{ item: 0, x: 3, y: 3, w: 60, h: 16 }], 360, 360)[0];
  check("a label at the edge slides in", edgeLabel.x >= 30 && edgeLabel.y >= 8);
  const room = (x0: number, y0: number, x1: number, y1: number) => (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const own = { item: 0, x: 150, y: 150, w: 60, h: 16 };
  const pushed = placeLabels([{ ...own, home: room(110, 100, 190, 200) }], 360, 360, [[110, 140, 190, 160]]);
  check("a name in the way moves inside its own area", pushed.length === 1 && Math.abs(pushed[0].x - 150) <= 40 && Math.abs(pushed[0].y - 150) >= 17 && room(110, 100, 190, 200)(pushed[0].x, pushed[0].y));
  check("a name that doesn't fit its area waits for a closer look", placeLabels([{ ...own, home: room(140, 145, 160, 155) }], 360, 360).length === 0);
  const ramp = [{ sites: "A+B", ids: new Set([1]) }, { sites: "B", ids: new Set([2]) }];
  check("two pieces of a lane each name their own bombsite", sitesOf(ramp, 1) === "A+B" && sitesOf(ramp, 2) === "B" && sitesOf(ramp, 9) === "A+B");
  check("the last way to write it needs no room of its own", placeLabels([{ ...own, must: true, home: room(145, 145, 150, 150), once: "con" }, { ...own, item: 1, must: true, once: "con" }], 360, 360)[0]?.item === 1);
  check("the same name is written once", placeLabels([{ ...own, once: "ramp" }, { ...own, item: 1, y: 250, once: "ramp" }], 360, 360).length === 1);
  check("bombsites are A and B on every map", shortPlace("de_nuke", "Bombsite A") === "A" && shortPlace("de_ancient", "BombsiteB") === "B" && shortPlace("de_mirage", "Bombsite A") === "A" && shortPlace("de_nuke", "Ramp") === "Ramp");

  // The list after "accept all": a game name whose ground the zones took whole is not a second row.
  const place = (raw: string, short = raw, extra: Partial<CalloutPlace> = {}): CalloutPlace => ({ raw, human: raw, short, ctSpot: "", laneA: "", laneB: "", edited: false, ...extra });
  const M = 512;
  const grid = (x0: number, x1: number, id: number) => Array.from({ length: Math.ceil((x1 - x0) / 13) * 10 }, (_, i) => ({ x: x0 + (i % Math.ceil((x1 - x0) / 13)) * 13, y: 100 + Math.floor(i / Math.ceil((x1 - x0) / 13)) * 13, place: id, count: 50 }));
  const game = gameRegions([...grid(60, 180, 0), ...grid(200, 320, 1), ...grid(340, 460, 2)], 3, M, 13, null);
  const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const whole = withZoneRegions(game, [{ id: 3, polygons: [rect(20, 60, 190, 280)] }, { id: 4, polygons: [rect(190, 60, 318, 280)] }, { id: 5, polygons: [rect(400, 110, 412, 118)] }], null);
  const grounded = groundedOwners(whole);
  check("a game name under zones has no ground, one beside them does", groundedOwners(game).size === 3 && !grounded.has(0) && grounded.has(2) && grounded.has(3) && grounded.has(5));
  const strip = withZoneRegions(game, [{ id: 3, polygons: [rect(20, 60, 190, 280)] }, { id: 4, polygons: [rect(190, 60, 326, 280)] }], null);
  strip.own.forEach((v, i) => v === 1 && (strip.own[i] = -1));
  for (let i = 0; i < 30; i++) strip.own[(300 + 2 * i) * M + 250] = 1;
  check("crumbs between zones are not ground", !groundedOwners(strip).has(1));
  const zonesNow = [zone("u1", "Underpass", 0, 0, 10), zone("s", "Short", 0, 0, 10), zone("u2", "Underpass", 90, 0, 10, { ctSpot: "Window", laneB: "Mid" })];
  const rows = calloutRows(zonesNow, [place("SnipersNest", "Window"), place("Catwalk", "short"), place("Łącznik"), place("Alley")]);
  check("one alphabetical list, each name once", rows.map((r) => r.name).join() === "Alley,Łącznik,Short,Underpass,Window");
  check("pieces of a name share its row, zones first", rows[3].picks.length === 2 && rows[3].ctSpot === "Window" && rows[3].lanes === "Mid → B" && rows[2].picks.map((p) => p.kind).join() === "zone,place" && rows[4].human === "SnipersNest" && rows[2].human === "");
  check("lanes are written as on the map", laneText([{ laneA: "Mid", laneB: "Mid" }]) === "Mid → A+B" && laneText([{ laneA: "", laneB: "B Apps" }]) === "B Apps → B" && laneText([{ laneA: "Con", laneB: "Short" }]) === "Con → A · Short → B" && laneText([{ laneA: "Ramp", laneB: "Ramp" }, { laneA: "", laneB: "Ramp" }]) === "Ramp → A+B" && laneText([{ laneA: "", laneB: "" }]) === "");
  const [spot] = spotsOf(whole, new Set([5]));
  check("a tiny zone still has a spot for its name, on its own ground", !!spot && ownerIdAt(whole, spot.x, spot.y) === 5 && spot.x > spot.box[0] && spot.x < spot.box[2] && spotsOf(whole, new Set([0])).length === 0);

  const form = (n: number) => pluralForm("pl", n);
  check("Polish plural: 1 strefę, 43 strefy, 38 stref", form(1) === "one" && form(43) === "few" && form(38) === "many" && form(12) === "many");
}

// ─── 7. Roles ────────────────────────────────────────────
{
  const list: ZoneOverride[] = zoneProposals("de_nuke");
  const orders = (zones: ZoneOverride[]) => [zones, [...zones].reverse(), [...zones].sort((a, b) => a.name.length - b.name.length || (a.name < b.name ? 1 : -1))];
  /** The zones of a name as `<CT position> <lane to A> <lane to B>`: unknown floor, upper, lower. */
  const said = (map: string, name: string, zones: ZoneOverride[]) => {
    registerMapLanes("test", applyOverrides(map, [], zones));
    return [undefined, "upper", "lower"].map((level) => Object.values(placeRole("test", name, level)).map((v) => v || "-").join(" ")).join(" | ");
  };
  const everyOrder = (map: string, name: string, want: string, zones = list) => orders(zones).every((z) => said(map, name, z) === want);
  for (const map of ["de_nuke", "no_table"]) {
    check(`${map}: Ramp leads to A and B upstairs, only to B downstairs, in any order`, everyOrder(map, "Ramp", "Ramp Ramp Ramp | Ramp Ramp Ramp | Ramp - Ramp"));
    check(`${map}: so does Headshot`, everyOrder(map, "Headshot", "Ramp Ramp Ramp | Ramp Ramp Ramp | Ramp - Ramp"));
  }
  check("Vents belongs to A upstairs and to B downstairs; without the floor the map's table decides", everyOrder("de_nuke", "Vents", "B Vents Vents | A Vents Vents | B Vents Vents"));
  check("…and without a table the position stays unknown, the way in does not", everyOrder("no_table", "Vents", "- Vents Vents | A Vents Vents | B Vents Vents"));
  const oneFloor: ZoneOverride[] = [{ name: "Ramp", level: "upper", ctSpot: "A", laneA: "", laneB: "" }];
  check("a zone on one floor wins over the table there, the other floor keeps the table", everyOrder("de_nuke", "Ramp", "A - - | A - - | Ramp Ramp Ramp", oneFloor));
  check("a zone without a floor wins on both", everyOrder("de_nuke", "Ramp", "A - - | A - - | A - -", [{ ...oneFloor[0], level: "" }]));
  registerMapLanes("test", applyOverrides("de_nuke", [{ place: "ramp", name: "Rampa", ctSpot: "B", laneA: "", laneB: null }]));
  check("an admin's correction of a game name still works", shortPlace("test", "Ramp") === "Rampa" && ctSpotOf("test", "Ramp") === "B" && placeRole("test", "Ramp").laneA === "" && placeRole("test", "Ramp").laneB === "Ramp" && ctSpotOf("de_nuke", "Ramp") === "Ramp");
  check("CT positions are listed in one order", new Set(orders(list).map((zones) => applyOverrides("no_table", [], zones)?.ctSpots.map((s) => s.name).join())).size === 1);

  // The table and the proposals say the same about a name they share.
  const table = mapLanes("de_nuke")!;
  const apart = list.filter((p) => {
    const own = placeRole("de_nuke", p.name);
    return Object.values(own).some(Boolean) && p.name !== "Vents" && !(p.name === "Ramp" && p.level === "lower") && (own.ctSpot !== p.ctSpot || own.laneA !== p.laneA || own.laneB !== p.laneB) && !(p.name === "Silo" && !own.ctSpot);
  });
  check(`Nuke: a name from the table means the same in the proposals ${apart.map((p) => p.name).join()}`, apart.length === 0);
  const knows = (groups: Array<{ name: string }>, v: string) => !v || groups.some((g) => g.name === v);
  check("Nuke: proposals use the table's CT positions and T lanes", list.every((p) => knows(table.ctSpots, p.ctSpot) && knows(table.lanes.A, p.laneA) && knows(table.lanes.B, p.laneB)));
  check("Nuke: both bombsites and Heaven belong to a position, Lobby to none", ctSpotOf("de_nuke", "Bombsite A") === "A" && ctSpotOf("de_nuke", "Heaven") === "A" && ctSpotOf("de_nuke", "Bombsite B") === "B" && ctSpotOf("de_nuke", "Lobby") === null);

  // Routes from a real demo.
  const nuke = (site: "A" | "B", ...path: string[]) => laneOf("de_nuke", site, ["T Spawn", "Outside", ...path]);
  check("Nuke: the door used, not the first one looked into", nuke("A", "Lobby", "Squeaky", "Lobby", "Hut", "Bombsite A") === "Hut" && nuke("A", "Lobby", "Hut", "Lobby", "Squeaky", "Bombsite A") === "Squeaky" && nuke("A", "Mini", "Bombsite A") === "Mini");
  check("Nuke: Secret and Vents to B, Vents to A, Ramp", nuke("B", "Secret", "Tunnels", "Decon", "Bombsite B") === "Secret" && nuke("B", "Lobby", "Hut", "Bombsite A", "Vents", "Tunnels", "Bombsite B") === "Vents" && nuke("A", "Secret", "Tunnels", "Vents", "Bombsite A") === "Vents" && nuke("B", "Lobby", "Vending", "Trophy", "Control", "Ramp", "Bombsite B") === "Ramp");
  check("Nuke: whoever stays outside or in Lobby is not part of the hit", nuke("A") === null && nuke("A", "Lobby") === null && nuke("A", "Lobby", "Bombsite A") === "Lobby");
  check("Mirage: the first lane, Mid only when nothing else", laneOf("de_mirage", "A", ["T Spawn", "Top of Mid", "Connector", "Jungle"]) === "Con" && laneOf("de_mirage", "A", ["T Spawn", "Middle"]) === "Mid" && laneOf("de_mirage", "A", ["T Spawn", "T Ramp", "Palace"]) === "Rampa");
}

// ─── 8. Floors ───────────────────────────────────────────
{
  // Both floors on one picture: the lower one drawn 512 px to the right.
  const to = (x: number, y: number, z?: number | null) => ({ x: x / 10 + (z != null && z < -495 ? 512 : 0), y: 300 - y / 10 });
  const from = (cx: number, cy: number) => ({ x: (cx % 512) * 10, y: (300 - cy) * 10, level: cx >= 512 ? "lower" : "upper" });
  check("floor layout is read from the transform", floorModeOf(to, -495) === "side" && floorModeOf((x, y) => ({ x, y }), -495) === "switch" && floorModeOf(to, undefined) === "one");
  const plane = makePlane(to, from, "side", "", -495);
  check("side by side: a painted spot knows its floor", plane.toWorld([700, 100]).level === "lower" && plane.toWorld([100, 100]).level === "upper" && plane.toCanvas([1880, 2000], "lower")[0] === 700);
  check("side by side: a zone of every floor is drawn twice", plane.floorsOf("").length === 2 && plane.floorsOf("lower").join() === "lower");
  const { half } = makeFloors(null, plane).of("lower");
  const paint = emptyMask(SIZE);
  stampLine(paint, [530, 200], [480, 200], 40, 1, half);
  check("paint stays on its floor's half", maskArea(paint) > 0 && !paint.data.some((v, i) => v && i % SIZE < 512));
  const one = makePlane(to, from, "switch", "lower", -495);
  check("with a switch the floor shown decides", one.toWorld([100, 100]).level === "lower" && one.floorsOf("").join() === "lower");
  for (const map of Object.keys(MAP_CONFIGS)) {
    const { mode, lowerBelow } = zoneRadar(map, "");
    if ((mode === "one") !== (lowerBelow == null)) check(`${map}: floor layout`, false);
  }
}

// ─── 8. Radar pictures ───────────────────────────────────
{
  const nuke = radarConfigFor("de_nuke")!;
  const to = makeWorldToCanvas(nuke);
  const from = makeCanvasToWorld(nuke);
  // B on Nuke is under A: same x and y, 300 units lower.
  const [a, b] = [to(640, -900, -400), to(640, -900, -700)];
  check("Nuke: the same spot on two floors is drawn in two places", Math.hypot(a.x - b.x, a.y - b.y) > 200);
  const [wa, wb] = [from(a.x, a.y), from(b.x, b.y)];
  check("Nuke: a click finds the spot and its floor", wa.level === "upper" && wb.level === "lower" && [wa, wb].every((w) => Math.abs(w.x - 640) < 0.01 && Math.abs(w.y + 900) < 0.01));
  check("an unknown height is drawn upstairs", to(640, -900).x === a.x);
  const train = radarConfigFor("de_train")!;
  check("Train: both floors share one outline", makeWorldToCanvas(train)(0, 0, -200).x === makeWorldToCanvas(train)(0, 0, 200).x);
  for (const map of Object.keys(MAP_CONFIGS)) {
    const c = MAP_CONFIGS[map].content;
    if (c.x < 0 || c.y < 0 || c.x + c.w > 1024 || c.y + c.h > 1024 || Math.max(c.w, c.h) < 950) check(`${map}: the map fills its picture`, false);
  }
}

/** The boxes in radar-layout.json against what the pictures really show. */
async function checkRadarBoxes() {
  for (const { name, radarImage, content, lower } of Object.values(MAP_CONFIGS)) {
    const { data, info } = await sharp(`public${radarImage}`).extractChannel("alpha").raw().toBuffer({ resolveWithObject: true });
    const k = info.width / 1024;
    /** Drawn part of the picture inside a box, in 1024 px units: x0, y0, x1, y1. */
    const drawn = (x0: number, y0: number, x1: number, y1: number) => {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let y = Math.max(0, Math.round(y0 * k)); y < Math.min(info.height, y1 * k); y++) {
        for (let x = Math.max(0, Math.round(x0 * k)); x < Math.min(info.width, x1 * k); x++) {
          if (data[y * info.width + x] < 128) continue;
          b[0] = Math.min(b[0], x / k);
          b[1] = Math.min(b[1], y / k);
          b[2] = Math.max(b[2], (x + 1) / k);
          b[3] = Math.max(b[3], (y + 1) / k);
        }
      }
      return b;
    };
    const fits = (b: { x: number; y: number; w: number; h: number }, d: number[]) =>
      [b.x, b.y, b.x + b.w, b.y + b.h].every((v, i) => Math.abs(v - d[i]) <= 1.5);
    check(`${name}: the map's box is what the picture shows`, fits(content, drawn(0, 0, 1024, 1024)));
    const b = lower?.box;
    if (!b) continue;
    // 12 px more on every side: a box that is too small shows up as well.
    check(`${name}: the lower floor's box is what the picture shows`, fits(b, drawn(b.x - 12, b.y - 12, b.x + b.w + 12, b.y + b.h + 12)));
    const sign = floorLabelAt(MAP_CONFIGS[name])!;
    // "▼ Dół" at 12 px on a phone (330 px wide canvas): about 118 × 37 px of the picture.
    check(`${name}: the lower floor's name covers no floor`, drawn(sign.x, sign.y - 37, sign.x + 118, sign.y)[0] === Infinity);
  }
}

checkRadarBoxes().then(() => checkLabels(check)).then(() => {
  let failed = 0;
  for (const [label, ok] of checks) {
    console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
    if (!ok) failed++;
  }
  console.log(`\n${checks.length - failed}/${checks.length} passed`);
  process.exit(failed > 0 ? 1 : 0);
});
