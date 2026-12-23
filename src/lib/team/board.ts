/**
 * Tactic board data (S17): a map with numbered steps, each a list of items —
 * player tokens, utility, arrows, freehand lines and text. Coordinates are
 * normalised to the radar (0–1, x right, y down), so a board does not depend
 * on the canvas size it was drawn at. Version 1 boards used the game's
 * uncropped radar; `parseBoardData` moves them onto the cropped picture.
 *
 * What moves is data, not a drawing: an arrow with `by` is that player's way
 * through the step, a grenade with `by` or `from` knows who throws it from
 * where. `playFrame` (canvas/board-draw.ts) turns that into motion.
 *
 * The zod schema is the single gate for what the API stores; it also bounds
 * the size (a board must fit the 64 KB JSON body limit, S29).
 *
 * Pure module, covered by `npm run test:team`.
 */
import { z } from "zod";
import { makeWorldToCanvas, type RadarConfig } from "@/lib/canvas/radar";
import { fromFullRadar, getMapConfig } from "@/lib/utils/maps";
import type { RoundBreakdown } from "./antistrat";

export const BOARD_VERSION = 2;
export const MAX_STEPS = 12;
export const MAX_ITEMS = 80;
export const MAX_POINTS = 120;
export const MAX_TEXT = 40;
export const BOARD_NAME_MAX = 60;
/** Serialised `data` above this is refused (body limit is 64 KB). */
export const MAX_BOARD_BYTES = 60_000;
/** Round clock at the end of freeze time, 1:55. */
export const ROUND_CLOCK_S = 115;

export const BOARD_COLORS = ["ct", "t", "accent", "lime", "mistake", "white"] as const;
export type BoardColor = (typeof BOARD_COLORS)[number];
export const UTILITY_TYPES = ["SMOKE", "FLASH", "MOLOTOV", "HE"] as const;
export type BoardUtility = (typeof UTILITY_TYPES)[number];

const coord = z.number().finite().min(0).max(1);
const id = z.string().min(1).max(24);
const point = z.tuple([coord, coord]);

export const boardItemSchema = z.discriminatedUnion("kind", [
  z.object({ id, kind: z.literal("player"), side: z.enum(["CT", "T"]), label: z.string().max(16), x: coord, y: coord }),
  z.object({
    id,
    kind: z.literal("util"),
    type: z.enum(UTILITY_TYPES),
    x: coord,
    y: coord,
    /** The player who throws it in this step (id of a player item). */
    by: id.optional(),
    /** Throw spot when the thrower is not on the board, or threw it elsewhere (a played round). */
    from: point.optional(),
  }),
  z.object({
    id,
    kind: z.literal("arrow"),
    color: z.enum(BOARD_COLORS),
    dashed: z.boolean().optional(),
    /** This player's way through the step; it starts where the player stands. */
    by: id.optional(),
    points: z.array(point).min(2).max(MAX_POINTS),
  }),
  z.object({ id, kind: z.literal("line"), color: z.enum(BOARD_COLORS), points: z.array(point).min(2).max(MAX_POINTS) }),
  z.object({ id, kind: z.literal("text"), color: z.enum(BOARD_COLORS), text: z.string().min(1).max(MAX_TEXT), x: coord, y: coord }),
]);

export const boardStepSchema = z.object({
  name: z.string().max(40),
  /** What the team does in this step (call, timing). */
  note: z.string().max(400).optional(),
  /** Round clock at the start of the step, seconds left (1:40 = 100). */
  clock: z.number().int().min(0).max(ROUND_CLOCK_S).optional(),
  items: z.array(boardItemSchema).max(MAX_ITEMS),
});

export const boardDataSchema = z.object({
  v: z.literal(BOARD_VERSION),
  steps: z.array(boardStepSchema).min(1).max(MAX_STEPS),
  /** The played round this board was made from, for the way back into the replay. */
  source: z.object({ matchId: z.string().min(1).max(40), round: z.number().int().min(1).max(200), tick: z.number().int().min(0) }).optional(),
});

export type BoardItem = z.infer<typeof boardItemSchema>;
export type BoardPlayer = Extract<BoardItem, { kind: "player" }>;
export type BoardNade = Extract<BoardItem, { kind: "util" }>;
export type BoardArrow = Extract<BoardItem, { kind: "arrow" }>;
export type BoardSide = "CT" | "T";
export type XY = [number, number];
export type BoardStep = z.infer<typeof boardStepSchema>;
export type BoardData = z.infer<typeof boardDataSchema>;

const boardDataV1Schema = boardDataSchema.extend({ v: z.literal(1) });

/** A version 1 board (drawn on the uncropped radar) on today's picture of `map`. */
function upgradeV1(data: z.infer<typeof boardDataV1Schema>, map: string): BoardData {
  const at = (x: number, y: number) => {
    const p = fromFullRadar(map, x, y);
    return { x: q(p.x), y: q(p.y) };
  };
  const move = (i: BoardItem): BoardItem =>
    "points" in i
      ? { ...i, points: i.points.map(([x, y]): [number, number] => { const p = at(x, y); return [p.x, p.y]; }) }
      : { ...i, ...at(i.x, i.y) };
  return { ...data, v: BOARD_VERSION, steps: data.steps.map((s) => ({ ...s, items: s.items.map(move) })) };
}

/** Parsed board data of a board on `map`, or null when it is not a valid board / too big. */
export function parseBoardData(raw: unknown, map: string): BoardData | null {
  const v1 = boardDataV1Schema.safeParse(raw);
  const parsed = boardDataSchema.safeParse(v1.success ? upgradeV1(v1.data, map) : raw);
  if (!parsed.success) return null;
  if (JSON.stringify(parsed.data).length > MAX_BOARD_BYTES) return null;
  return parsed.data;
}

/** Rounded to 4 decimals (0.1 px on a 1024 px canvas) to keep boards small. */
export const q = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000;

/**
 * Where the five wait on a new board: on the spawn's floor of each map, a token
 * apart on a 360 px phone (`test:team` checks both). Numbers, not computed: the
 * spawns are too small and too oddly shaped for one pattern.
 */
const SPAWNS: Record<string, Record<BoardSide, XY[]> | undefined> = {
  de_ancient: {
    CT: [[0.485, 0.055], [0.555, 0.055], [0.52, 0.11], [0.485, 0.165], [0.555, 0.165]],
    T: [[0.52, 0.815], [0.46, 0.84], [0.535, 0.88], [0.455, 0.905], [0.51, 0.94]],
  },
  de_anubis: {
    CT: [[0.37, 0.195], [0.46, 0.195], [0.415, 0.24], [0.355, 0.255], [0.475, 0.255]],
    T: [[0.46, 0.89], [0.525, 0.89], [0.415, 0.935], [0.475, 0.95], [0.54, 0.95]],
  },
  de_cache: {
    CT: [[0.05, 0.425], [0.12, 0.45], [0.065, 0.5], [0.13, 0.54], [0.065, 0.58]],
    T: [[0.883, 0.51], [0.958, 0.51], [0.92, 0.575], [0.883, 0.64], [0.958, 0.64]],
  },
  de_dust2: {
    CT: [[0.58, 0.18], [0.58, 0.25], [0.51, 0.245], [0.44, 0.21], [0.445, 0.285]],
    T: [[0.31, 0.87], [0.38, 0.87], [0.45, 0.87], [0.345, 0.93], [0.415, 0.93]],
  },
  de_inferno: {
    CT: [[0.835, 0.215], [0.89, 0.265], [0.82, 0.29], [0.915, 0.335], [0.89, 0.405]],
    T: [[0.06, 0.64], [0.06, 0.715], [0.06, 0.79], [0.135, 0.74], [0.13, 0.815]],
  },
  de_mirage: {
    CT: [[0.275, 0.625], [0.275, 0.7], [0.275, 0.775], [0.2, 0.735], [0.335, 0.825]],
    T: [[0.93, 0.22], [0.905, 0.29], [0.95, 0.35], [0.905, 0.41], [0.935, 0.48]],
  },
  de_nuke: {
    CT: [[0.945, 0.335], [0.955, 0.26], [0.88, 0.275], [0.805, 0.262], [0.73, 0.275]],
    T: [[0.045, 0.3], [0.036, 0.375], [0.11, 0.36], [0.184, 0.355], [0.257, 0.377]],
  },
};
export const spawnSpots = (map: string | undefined, side: BoardSide): XY[] | null => SPAWNS[map ?? ""]?.[side] ?? null;

const other = (side: BoardSide): BoardSide => (side === "CT" ? "T" : "CT");

/** Five tokens at their spawn; a map without a known one gets a row at the edge of its picture. */
function spawnTokens(side: BoardSide, map: string | undefined, names: string[] = [], prefix: string = side.toLowerCase()): BoardPlayer[] {
  const { x, y, w, h } = getMapConfig(map ?? "")?.content ?? { x: 0, y: 0, w: 1024, h: 1024 };
  const edge = (side === "CT" ? y + 36 : y + h - 36) / 1024;
  const spots = spawnSpots(map, side) ?? Array.from({ length: 5 }, (_, i): XY => [q((x + w * (0.1 + i * 0.09)) / 1024), q(edge)]);
  return Array.from({ length: 5 }, (_, i) => ({
    id: `${prefix}${i + 1}`,
    kind: "player" as const,
    side,
    label: (names[i] ?? "").trim().slice(0, 16) || String(i + 1),
    x: spots[i][0],
    y: spots[i][1],
  }));
}

/** Five CT and five T tokens of an empty step. */
export function defaultItems(map?: string): BoardItem[] {
  return [...spawnTokens("CT", map), ...spawnTokens("T", map)];
}

/** An empty board; with a side only our five stand on it, under their names when known. */
export function emptyBoard(stepName = "", opts: { map?: string; side?: BoardSide | null; names?: string[] } = {}): BoardData {
  const items = opts.side ? spawnTokens(opts.side, opts.map, opts.names) : defaultItems(opts.map);
  return { v: BOARD_VERSION, steps: [{ name: stepName, items }] };
}

/** World position → normalised radar position (null config = Mirage's numbers). */
export function worldToBoard(config: RadarConfig | null, x: number, y: number, z?: number | null): { x: number; y: number } {
  const p = makeWorldToCanvas(config, 1)(x, y, z);
  return { x: q(p.x), y: q(p.y) };
}

/** A config's map name, from its picture: the callers of the builders only have the config. */
const mapOf = (config: RadarConfig | null) => config?.radarImage.match(/\/(\w+)_radar\.\w+$/)?.[1];

/**
 * A board with the rival's typical positions (anti-strat): their tokens on
 * their side by name, plus our five at our spawn.
 */
export function boardFromTokens(
  config: RadarConfig | null,
  rivalSide: BoardSide,
  tokens: Array<{ name: string; x: number; y: number }>,
  ourNames: string[] = []
): BoardData {
  const items: BoardItem[] = tokens.slice(0, 5).map((t, i) => {
    const p = worldToBoard(config, t.x, t.y);
    return { id: `r${i + 1}`, kind: "player", side: rivalSide, label: t.name.slice(0, 16), x: p.x, y: p.y };
  });
  items.push(...spawnTokens(other(rivalSide), mapOf(config), ourNames, "o"));
  return { v: BOARD_VERSION, steps: [{ name: "", items }] };
}

/**
 * A board of one played round (team analysis → "Na tablicę"): step 1 the
 * team's positions at the default probe with their names, step 2 the same
 * players with the grenades they threw, our five at our spawn. Positions
 * without coordinates (old cached reports) are left out.
 */
export function boardFromRound(
  config: RadarConfig | null,
  side: BoardSide,
  players: Array<{ name: string; x?: number; y?: number }>,
  /** `from` as a point (play maps) or `fx`/`fy` next to a callout name (round breakdowns). */
  utility: Array<{ type: string; x?: number; y?: number; from?: { x: number; y: number } | string | null; fx?: number; fy?: number }>,
  notes: { setup: string; utility: string }
): BoardData {
  const tokens: BoardItem[] = players
    .filter((p) => p.x != null && p.y != null)
    .slice(0, 5)
    .map((p, i) => {
      const w = worldToBoard(config, p.x!, p.y!);
      return { id: `r${i + 1}`, kind: "player", side, label: p.name.slice(0, 16), x: w.x, y: w.y };
    });
  tokens.push(...spawnTokens(other(side), mapOf(config), [], "o"));
  const utilItems = utility
    .flatMap((u): BoardNade[] => {
      if (u.x == null || u.y == null || !(UTILITY_TYPES as readonly string[]).includes(u.type)) return [];
      const spot = u.from && typeof u.from === "object" ? u.from : u.fx != null && u.fy != null ? { x: u.fx, y: u.fy } : null;
      const f = spot && worldToBoard(config, spot.x, spot.y);
      return [{ id: "", kind: "util", type: u.type as BoardUtility, ...worldToBoard(config, u.x, u.y), ...(f ? { from: [f.x, f.y] as XY } : {}) }];
    })
    .slice(0, 20)
    .map((u, i) => ({ ...u, id: `u${i + 1}` }));
  return {
    v: BOARD_VERSION,
    steps: [
      { name: "Ustawienie", note: notes.setup.slice(0, 400), items: tokens },
      { name: "Granaty", note: notes.utility.slice(0, 400), items: [...tokens.map((i) => ({ ...i })), ...utilItems] },
    ],
  };
}

/** The players gather this long before the hit. */
const GATHER_S = 10;
const T_DEFAULT_S = 15;
const CT_SETUP_S = 20;
/** Shorter ways than this (share of the radar) are not worth an arrow. */
const MIN_WAY = 0.025;

/**
 * A played round as a tactic that moves: the ways the five really took and the
 * grenades with who threw them from where. T: default, gathering, hit, plant;
 * CT: the setup with its early utility. Null when the round has no positions.
 */
export function boardFromPlay(
  config: RadarConfig | null,
  r: Pick<RoundBreakdown, "matchId" | "round" | "side" | "tick" | "positions" | "paths" | "thrown" | "duels" | "hitS" | "plantS">,
  nameOf: (steamId: string) => string,
  stepNames: { start: string; setup: string; gather: string; hit: string; plant: string }
): BoardData | null {
  const at = (x: number, y: number): XY => {
    const p = worldToBoard(config, x, y);
    return [p.x, p.y];
  };
  const diedAt = new Map(r.duels.filter((d) => d.ours).map((d) => [d.victim, d.s]));
  const ids = r.side === "T" ? r.paths.map((p) => p.steamId) : r.positions.filter((p) => p.x != null && !p.dead).map((p) => p.steamId);
  const tokenId = new Map(ids.slice(0, 5).map((id, i) => [id, `p${i + 1}`]));
  if (tokenId.size === 0) return null;

  const times: Array<{ s: number; name: string }> = [];
  if (r.side === "CT") times.push({ s: CT_SETUP_S, name: stepNames.setup });
  else {
    const hit = r.hitS;
    if (hit == null || hit > T_DEFAULT_S + 5) times.push({ s: T_DEFAULT_S, name: stepNames.start });
    if (hit != null) {
      if (hit > T_DEFAULT_S + 2 * GATHER_S) times.push({ s: hit - GATHER_S, name: stepNames.gather });
      times.push({ s: hit, name: stepNames.hit });
      if (r.plantS != null && r.plantS > hit + 2) times.push({ s: r.plantS, name: stepNames.plant });
    }
  }

  const steps = times.map(({ s, name }, i): BoardStep => {
    const until = times[i + 1]?.s ?? Infinity;
    const items: BoardItem[] = [];
    for (const [steamId, id] of tokenId) {
      if ((diedAt.get(steamId) ?? Infinity) <= s) continue;
      const route = r.paths.find((p) => p.steamId === steamId)?.points ?? [];
      const spot = r.positions.find((p) => p.steamId === steamId);
      // The last point he reached: route points are only kept while he moves.
      const here = route.filter((p) => p[2] <= s).pop() ?? route[0] ?? (spot?.x != null && spot.y != null ? [spot.x, spot.y] : null);
      if (!here) continue;
      const start = at(here[0], here[1]);
      items.push({ id, kind: "player", side: r.side, label: (nameOf(steamId) || id.slice(1)).slice(0, 16), x: start[0], y: start[1] });
      const way = simplifyStroke([start, ...route.filter((p) => p[2] > s && p[2] <= until).map((p) => at(p[0], p[1]))]);
      const end = way[way.length - 1];
      if (way.length > 1 && Math.hypot(end[0] - start[0], end[1] - start[1]) > MIN_WAY)
        items.push({ id: `${id}w${i + 1}`, kind: "arrow", by: id, color: r.side === "CT" ? "ct" : "t", points: way });
    }
    // The first step also has what was thrown on the way to it, the last one only its first seconds.
    const nades = r.thrown.filter((g) => g.x != null && g.y != null && (i === 0 || g.s >= s) && g.s < Math.min(until, i === times.length - 1 ? s + 12 : Infinity));
    nades.slice(0, 20).forEach((g, k) => {
      const type = g.type === "INCENDIARY" ? "MOLOTOV" : g.type;
      if (!(UTILITY_TYPES as readonly string[]).includes(type)) return;
      const [x, y] = at(g.x!, g.y!);
      const by = tokenId.get(g.by);
      items.push({
        id: `n${i + 1}_${k + 1}`,
        kind: "util",
        type: type as BoardUtility,
        x,
        y,
        ...(by ? { by } : {}),
        ...(g.fx != null && g.fy != null ? { from: at(g.fx, g.fy) } : {}),
      });
    });
    return { name, clock: Math.max(0, Math.round(ROUND_CLOCK_S - s)), items };
  });
  // Smokes and fires of one step are still there in the next.
  for (let i = 1; i < steps.length; i++) steps[i].items.push(...lasting(steps[i - 1].items));
  return { v: BOARD_VERSION, steps, source: { matchId: r.matchId, round: r.round, tick: Math.max(0, Math.round(r.tick)) } };
}

// ─── Editing ─────────────────────────────────────────────

export const playerIn = (step: BoardStep, id: string) => step.items.find((i): i is BoardPlayer => i.kind === "player" && i.id === id);
export const wayOf = (step: BoardStep, id: string) => step.items.find((i): i is BoardArrow => i.kind === "arrow" && i.by === id);
/** Where a player is when the step ends: the tip of his arrow, or where he stands. */
export function endOf(step: BoardStep, id: string): XY | null {
  const way = wayOf(step, id);
  if (way) return way.points[way.points.length - 1];
  const p = playerIn(step, id);
  return p ? [p.x, p.y] : null;
}

const lasting = (items: BoardItem[]): BoardItem[] =>
  items.flatMap((i) => (i.kind === "util" && (i.type === "SMOKE" || i.type === "MOLOTOV") ? [{ id: i.id, kind: i.kind, type: i.type, x: i.x, y: i.y }] : []));

/** A new step that starts where the previous one ended: players at the tip of their arrows, smokes and fires still there, no drawings. */
export function nextStep(prev: BoardStep, name: string): BoardStep {
  const players = prev.items.flatMap((i): BoardItem[] => {
    if (i.kind !== "player") return [];
    const [x, y] = endOf(prev, i.id)!;
    return [{ ...i, x, y }];
  });
  return { name, items: [...players, ...lasting(prev.items)] };
}

/** Players stand where the step puts them, arrows start at their player. */
function place(step: BoardStep, id: string, [x, y]: XY): BoardStep {
  return {
    ...step,
    items: step.items.map((i) => {
      if (i.kind === "player" && i.id === id) return { ...i, x, y };
      if (i.kind === "arrow" && i.by === id) return { ...i, points: [[x, y], ...i.points.slice(1)] };
      return i;
    }),
  };
}

const same = (a: XY | null, b: XY | null) => !!a && !!b && a[0] === b[0] && a[1] === b[1];

/**
 * Changes one player's step with `fn`; if that moves where he ends up, the
 * later steps he had simply started from there start from the new spot. A step
 * where he was put somewhere else on purpose stays as it is.
 */
export function editPlayer(steps: BoardStep[], at: number, id: string, fn: (step: BoardStep) => BoardStep): BoardStep[] {
  const out = [...steps];
  const old = endOf(steps[at], id);
  out[at] = fn(steps[at]);
  const now = endOf(out[at], id);
  if (!now || same(old, now)) return out;
  for (let i = at + 1; i < steps.length; i++) {
    const p = playerIn(steps[i], id);
    if (!p || !same([p.x, p.y], old)) break;
    out[i] = place(steps[i], id, now);
    if (wayOf(steps[i], id)) break;
  }
  return out;
}

export const movePlayer = (steps: BoardStep[], at: number, id: string, x: number, y: number) => editPlayer(steps, at, id, (s) => place(s, id, [q(x), q(y)]));

/** One arrow per player and step: a new one replaces the old. */
export function setWay(steps: BoardStep[], at: number, way: BoardArrow & { by: string }): BoardStep[] {
  return editPlayer(steps, at, way.by, (s) => ({ ...s, items: [...s.items.filter((i) => !(i.kind === "arrow" && i.by === way.by)), way] }));
}

/** A player joins from this step on. */
export function addPlayer(steps: BoardStep[], at: number, player: BoardPlayer): BoardStep[] {
  return steps.map((s, i) => (i >= at && !playerIn(s, player.id) ? { ...s, items: [...s.items, { ...player }] } : s));
}

/** Removes an item from a step. A player goes from the later steps too, with his arrows; a smoke or fire with what is left of it. */
export function removeItem(steps: BoardStep[], at: number, id: string): BoardStep[] {
  const item = steps[at].items.find((i) => i.id === id);
  if (!item) return steps;
  if (item.kind === "arrow" && item.by) return editPlayer(steps, at, item.by, (s) => ({ ...s, items: s.items.filter((i) => i.id !== id) }));
  const onwards = item.kind === "player" || item.kind === "util";
  return steps.map((s, n) => {
    if (n < at || (n > at && !onwards)) return s;
    return {
      ...s,
      items: s.items.flatMap((i): BoardItem[] => {
        if (i.id === id || (i.kind === "arrow" && i.by === id)) return [];
        if (i.kind !== "util" || i.by !== id) return [i];
        // The grenade stays: somebody else will have to throw it.
        const loose = { ...i };
        delete loose.by;
        return [loose];
      }),
    };
  });
}

/** Who throws a grenade; null = nobody yet. The spot of the played throw goes: it was another player's. */
export const setThrower = (step: BoardStep, nadeId: string, by: string | null): BoardStep => ({
  ...step,
  items: step.items.map((i) => (i.kind === "util" && i.id === nadeId ? { id: i.id, kind: i.kind, type: i.type, x: i.x, y: i.y, ...(by ? { by } : {}) } : i)),
});

/** A player has one name on the whole board. */
export const renamePlayer = (steps: BoardStep[], id: string, label: string): BoardStep[] =>
  steps.map((s) => ({ ...s, items: s.items.map((i) => (i.kind === "player" && i.id === id ? { ...i, label: label.slice(0, 16) } : i)) }));

/** A step's own name; older boards numbered their steps instead of leaving the name out. */
export const stepName = (s: BoardStep): string => (/^\d*$/.test(s.name.trim()) ? "" : s.name);

const renumber = (steps: BoardStep[]) => steps.map((s, i) => (/^\d+$/.test(s.name) ? { ...s, name: String(i + 1) } : s));

export function insertStep(steps: BoardStep[], after: number): BoardStep[] {
  if (steps.length >= MAX_STEPS) return steps;
  return renumber([...steps.slice(0, after + 1), nextStep(steps[after], ""), ...steps.slice(after + 1)]);
}

export const deleteStep = (steps: BoardStep[], at: number): BoardStep[] => (steps.length <= 1 ? steps : renumber(steps.filter((_, i) => i !== at)));

/** Short unique id for a new item. */
export function newItemId(existing: Iterable<string>): string {
  const used = new Set(existing);
  for (let n = used.size + 1; ; n++) {
    const id = `i${n.toString(36)}`;
    if (!used.has(id)) return id;
  }
}

/** Ramer–Douglas–Peucker: the points that matter for the shape, both ends kept. */
function thin(points: XY[], tolerance: number): XY[] {
  if (points.length <= 2) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    // A closed loop has no line between its ends: measure from the point.
    const d = len < 1e-6 ? Math.hypot(x - a[0], y - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / len;
    if (d > far) [far, at] = [d, i];
  }
  if (far <= tolerance) return [a, b];
  return [...thin(points.slice(0, at + 1), tolerance).slice(0, -1), ...thin(points.slice(at), tolerance)];
}

/**
 * Freehand / arrow stroke with only the points its shape needs (a hand-drawn
 * line of 300 samples keeps 10–30), at most MAX_POINTS. `tolerance` is how far
 * the line may move, 0.0015 = 1.5 px on the 1024 px radar.
 */
export function simplifyStroke(points: XY[], tolerance = 0.0015): XY[] {
  let out = thin(points, tolerance);
  for (let k = tolerance * 2; out.length > MAX_POINTS; k *= 2) out = thin(points, k);
  return out.map(([x, y]) => [q(x), q(y)]);
}

/** What the request body will weigh: bytes, not characters (notes are Polish). */
export const boardBytes = (data: BoardData) => new TextEncoder().encode(JSON.stringify(data)).length;

/**
 * A board that is too big for a save, with its lines redrawn coarser until it
 * fits; null when even that is not enough, so the caller can refuse the last
 * change instead of losing it at the next save.
 */
export function fitBoard(data: BoardData, max = MAX_BOARD_BYTES): BoardData | null {
  let out = data;
  for (let tolerance = 0.003; boardBytes(out) > max; tolerance *= 2) {
    if (tolerance > 0.02) return null;
    const coarser = tolerance;
    out = {
      ...data,
      steps: data.steps.map((s) => ({ ...s, items: s.items.map((i) => ("points" in i ? { ...i, points: simplifyStroke(i.points, coarser) } : i)) })),
    };
  }
  return out;
}

/** "0:45" → 45 seconds left; null for anything that is not a time on the round clock. */
export function parseClock(text: string): number | null {
  const m = /^\s*(\d)?[:.]?(\d{2})\s*$/.exec(text);
  if (!m || Number(m[2]) > 59) return null;
  const s = Number(m[1] ?? 0) * 60 + Number(m[2]);
  return s <= ROUND_CLOCK_S ? s : null;
}

export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
