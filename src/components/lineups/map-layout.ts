/**
 * Where the circles of the lineup map go, so that every number drawn can be
 * read: apart from each other, and those with no room as one group circle that
 * opens into a ring on a tap. Pure (no React, no canvas); covered by
 * `npm run test:lineups`.
 */
import { cameraOn, inView, WHOLE_MAP, type Camera } from "@/components/maps/utility-layout";
import { spreadCircles, type Circle, type Spread } from "@/components/maps/utility-targets";
import type { LineupItem, Px } from "./types";

/** Drawn in the radar's 1024 units. */
export const SIZE = 1024;
/** `useCanvasUiScale` is 1 on a 720 px wide map. */
export const CSS_PX = SIZE / 720;
/** From this scale up (a map narrower than 420 CSS px) markers are smaller. */
export const NARROW_UI = 1.7;
/** A group opens into a ring with this much room for a finger, CSS px between middles. */
const RING_STEP = 36;

export interface Member {
  item: LineupItem;
  /** Of its row. */
  no: number;
  minor: boolean;
}

/** A circle at the landing (`home`), moved off its neighbours. */
export interface Node extends Spread<Circle> {
  /** One lineup, or several with no room for a circle each. */
  members: Member[];
}

type Draft = Circle & { members: Member[] };

export const isGroup = (n: Pick<Node, "members">) => n.members.length > 1;
/** To be changed: drawn over the rest, and its neighbours make room for it. */
export const hasChange = (n: Pick<Node, "members">) => n.members.some((m) => m.item.change > 0);

/** Radar pixels → the part of them on screen. */
export const through = (c: Camera, [x, y]: Px): { x: number; y: number } => ({ x: (x - c.x) * c.k, y: (y - c.y) * c.k });

/** `cameraOn` keeps room for captions on each side; here the outermost thing is a circle or a dot, which needs this much less. */
const TIGHTER = 0.87;

function closeOn(points: Px[]): Camera {
  const middle = (k: 0 | 1) => (Math.min(...points.map((p) => p[k])) + Math.max(...points.map((p) => p[k]))) / 2;
  const [cx, cy] = [middle(0), middle(1)];
  return cameraOn(points.map(([x, y]) => ({ x: cx + (x - cx) * TIGHTER, y: cy + (y - cy) * TIGHTER })), SIZE);
}

/**
 * The view that holds every throw from the hand to the landing. Spread too wide
 * for a closer one, the map opens whole (`cut`) and the button brings the landings near.
 */
export function openingCamera(area: ReadonlyArray<Pick<LineupItem, "start" | "land">>, mark: Px | null): { near: Camera; cut: boolean } {
  const also = mark ? [mark] : [];
  const fit = closeOn([...area.flatMap((i) => [i.start, i.land]), ...also]);
  return fit === WHOLE_MAP ? { near: closeOn([...area.map((i) => i.land), ...also]), cut: true } : { near: fit, cut: false };
}

const gap = (a: Circle, b: Circle) => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
/** One lies on the other: a number or a result in the edge may be hidden. */
export const collide = (a: Circle, b: Circle, px: number) => gap(a, b) < -0.5 * px;

const radius = (members: readonly Member[], narrow: boolean) => (members.length > 1 ? (narrow ? 13 : 16) : members[0].minor ? (narrow ? 9.5 : 11) : narrow ? 12 : 15);

/** Every circle at rest. No two of them collide. `ui`: from `useCanvasUiScale`. */
export function layoutNodes(members: readonly Member[], camera: Camera, ui: number): Node[] {
  const px = ui * CSS_PX;
  const narrow = ui > NARROW_UI;
  const draft = (of: Member[]): Draft => {
    const at = of.map((m) => through(camera, m.item.land));
    const mean = (k: "x" | "y") => at.reduce((s, p) => s + p[k], 0) / at.length;
    return { members: of, x: mean("x"), y: mean("y"), r: radius(of, narrow) * px };
  };
  // What the view leaves out must not be pushed back to its edge.
  let drafts = members.map((m) => draft([m])).filter((n) => inView(n, SIZE));
  for (;;) {
    const nodes = spreadCircles(drafts, (narrow ? 1.5 : 3) * px, SIZE);
    const close = nodes
      .flatMap((a, i) => nodes.slice(i + 1).map((b) => ({ a, b, gap: gap(a, b) })))
      .filter((p) => collide(p.a, p.b, px))
      .sort((p, q) => p.gap - q.gap);
    if (close.length === 0) return nodes.sort((a, b) => Number(hasChange(a)) - Number(hasChange(b)));
    // The worst pair only: the room it frees may be enough for the others.
    let { a, b } = close[0];
    // One to be changed stays by itself: the other joins its next neighbour instead.
    if (hasChange(a) !== hasChange(b)) {
      const other = hasChange(a) ? b : a;
      const next = nodes.filter((n) => n !== other && !hasChange(n)).sort((p, q) => gap(p, other) - gap(q, other))[0];
      if (next) [a, b] = [other, next];
    }
    drafts = [...drafts.filter((d) => d.members !== a.members && d.members !== b.members), draft([...a.members, ...b.members])];
  }
}

/** A group opened: its circles around the place, in the direction each one lies. */
export function openGroup(group: Node, camera: Camera, ui: number): Node[] {
  const px = ui * CSS_PX;
  const n = group.members.length;
  const r = radius([{ ...group.members[0], minor: false }], ui > NARROW_UI) * px;
  const ring = ((RING_STEP / 2) * px) / Math.sin(Math.PI / n);
  const inside = (v: number) => Math.min(SIZE - ring - r, Math.max(ring + r, v));
  const middle = { x: inside(group.x), y: inside(group.y) };
  return group.members
    .map((m) => ({ m, home: through(camera, m.item.land) }))
    .map((x) => ({ ...x, angle: Math.atan2(x.home.y - group.home.y, x.home.x - group.home.x) }))
    .sort((a, b) => a.angle - b.angle)
    .map(({ m, home, angle }, i, all) => {
      const a = all[0].angle + (i * Math.PI * 2) / n || angle;
      return { members: [m], home, r, x: middle.x + Math.cos(a) * ring, y: middle.y + Math.sin(a) * ring };
    });
}
