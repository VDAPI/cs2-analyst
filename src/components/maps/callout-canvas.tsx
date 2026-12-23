"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { radarConfigFor } from "@/lib/utils/maps";
import { drawZoneRadar, type Plane } from "@/lib/canvas/zone-radar";
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import { emptyMask, fillSlits, handleAt, isSimple, maskToPolygon, MAX_CORNERS, midpoint, polygonMask, stamp, stampLine, type Mask, type Pt } from "@/lib/canvas/zone-mask";
import { overlaps, placeLabels, type Box, type LabelRequest } from "@/lib/canvas/zone-regions";
import type { ZoneProposal } from "@/lib/team/zone-proposals";
import { zoneAt, zoneArea, insidePolygon, sameFloor, type Zone } from "@/lib/team/zones";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { besideLabel, besideSpots, groupLabels, ownerAt, ownerIdAt, polygonPath, polygonSpot, SIZE, sitesOf, type Area, type FloorMasks, type GroupLabel, type Lit, type Scene, type Spot } from "./callout-scene";
import { proposalZoneId, samePick, type CalloutPick, type CalloutSide } from "./callout-types";
import type { ZoneDraft } from "./callout-draft";

export type CalloutTool = "brush" | "eraser" | "corners";
/** Something the canvas can't do silently: shown as a hint next to the map. */
export type CalloutNotice = "piece" | "corners" | "crossed" | "floor" | null;

export interface CalloutCanvasHandle {
  /** Bring a zone into view (phones: large enough to touch its corners). */
  focus: (points: Pt[], level: string) => void;
  fit: () => void;
}

interface Props {
  ref?: Ref<CalloutCanvasHandle>;
  label: string;
  map: string;
  radar: HTMLImageElement | null;
  plane: Plane;
  floors: FloorMasks;
  scene: Scene | null;
  side: CalloutSide;
  zones: Zone[];
  selected: CalloutPick;
  onPick: (pick: CalloutPick) => void;
  /** Suggested zones, drawn dashed; `ready` ones can be accepted and are already in `scene`. */
  proposals: Array<{ proposal: ZoneProposal; ready: boolean }>;
  /** What a pick lights up when picked or pointed at, and its name; null = nothing there to pick. */
  litOf: (pick: NonNullable<CalloutPick>) => Lit | null;
  draft: ZoneDraft | null;
  tool: CalloutTool;
  /** Brush radius in screen pixels, so zooming in paints finer. */
  brush: number;
  /** Keep the paint inside the walls. */
  walls: boolean;
  corner: number | null;
  onCorner: (index: number | null) => void;
  onShape: (points: Pt[], level: string) => void;
  onNotice: (notice: CalloutNotice) => void;
  /** One line over the map, where the eyes are while painting. */
  hint?: string;
  className?: string;
}

interface View {
  /** CSS pixels per canvas pixel. */
  s: number;
  tx: number;
  ty: number;
}

const PAD = 12;
const MAX_ZOOM = 8;
const TAP_SLOP = 8;
const LOUPE = 116;

type Gesture =
  | { kind: "stroke"; id: number; work: Mask; value: 0 | 1; level: string; last: Pt; floor: Mask | null; prior: Pt[]; path: Pt[] }
  | { kind: "corner"; id: number; index: number; points: Pt[]; moved: boolean; touch: boolean }
  | { kind: "pan"; id: number; moved: boolean; pick: boolean }
  | { kind: "pinch"; dist: number; mid: Pt };

const byLabelRank = (a: Area, b: Area) => (b.anchors[0]?.area ?? 0) - (a.anchors[0]?.area ?? 0);
const smallest = (a: Area) => Math.min(...a.anchors.map((p) => p.area));
/** Where a name that fits nowhere on its own area looks for room, in screen pixels: on it, then around it. */
const BESIDE: Pt[] = [[0, 0], ...[20, 34].flatMap((r) => Array.from({ length: 8 }, (_, i): Pt => [r * 1.6 * Math.cos((i * Math.PI) / 4), r * Math.sin((i * Math.PI) / 4)]))];

/**
 * The callout map: areas coloured by CT position or T lane, names at a fixed
 * size on screen, and in edit mode a brush, an eraser and draggable corners.
 * One finger paints, two fingers zoom and pan; outside edit mode a finger
 * scrolls the page until the map is zoomed in.
 */
export function CalloutCanvas(props: Props) {
  const { ref, label, map, radar, plane, floors, scene, side, zones, selected, onPick, proposals, litOf, draft, tool, brush, corner, hint, className } = props;
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ s: 1, tx: 0, ty: 0 });
  /** The view follows the container until someone zooms or pans. */
  const touched = useRef(false);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const cursor = useRef<Pt | null>(null);
  const hover = useRef<CalloutPick>(null);
  const overlay = useRef<HTMLCanvasElement | null>(null);
  const frame = useRef(0);
  const [zoomed, setZoomed] = useState(false);
  const editing = draft !== null;

  // ─── View ───────────────────────────────────────────────
  const size = () => ({ w: boxRef.current?.clientWidth ?? 1, h: boxRef.current?.clientHeight ?? 1 });
  const fitScale = useCallback(() => {
    const { w, h } = size();
    const [x0, y0, x1, y1] = floors.box;
    return Math.max(0.05, Math.min((w - 2 * PAD) / (x1 - x0), (h - 2 * PAD) / (y1 - y0)));
  }, [floors]);

  const draw = useRef<() => void>(() => {});
  const repaint = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => draw.current());
  }, []);

  const setView = useCallback(
    (v: View) => {
      const { w, h } = size();
      const [x0, y0, x1, y1] = floors.box;
      const min = fitScale();
      const s = Math.min(min * MAX_ZOOM, Math.max(min, v.s));
      // The map never leaves the frame; smaller than the frame it sits in the middle.
      const axis = (at: number, from: number, to: number, room: number) => {
        const length = (to - from) * s;
        return length + 2 * PAD <= room + 0.5 ? (room - length) / 2 - from * s : Math.min(PAD - from * s, Math.max(room - PAD - to * s, at));
      };
      view.current = { s, tx: axis(v.tx, x0, x1, w), ty: axis(v.ty, y0, y1, h) };
      setZoomed(s > min * 1.01);
      repaint();
    },
    [fitScale, floors, repaint]
  );

  const zoomAt = useCallback(
    (factor: number, x: number, y: number) => {
      const v = view.current;
      const min = fitScale();
      const s = Math.min(min * MAX_ZOOM, Math.max(min, v.s * factor));
      touched.current = true;
      setView({ s, tx: x - ((x - v.tx) * s) / v.s, ty: y - ((y - v.ty) * s) / v.s });
    },
    [fitScale, setView]
  );
  const fit = useCallback(() => {
    touched.current = false;
    setView({ s: 0, tx: 0, ty: 0 });
  }, [setView]);

  useImperativeHandle(
    ref,
    () => ({
      fit,
      focus: (points, level) => {
        if (points.length < 3) return;
        const pts = points.map((p) => plane.toCanvas(p, plane.floorsOf(level)[0]));
        const xs = pts.map((p) => p[0]);
        const ys = pts.map((p) => p[1]);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const { w, h } = size();
        const wanted = Math.min((w * 0.62) / Math.max(20, x1 - x0), (h * 0.62) / Math.max(20, y1 - y0));
        const min = fitScale();
        // A big screen shows the zone well enough unless it is tiny.
        const s = w < 640 ? Math.min(wanted, min * 5) : Math.min(wanted, min * 2.2);
        touched.current = true;
        const k = Math.max(min, s);
        setView({ s: k, tx: w / 2 - ((x0 + x1) / 2) * k, ty: h / 2 - ((y0 + y1) / 2) * k });
      },
    }),
    [fit, fitScale, plane, setView]
  );

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return;
    const resize = () => {
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.round(box.clientWidth * dpr);
      canvas.height = Math.round(box.clientHeight * dpr);
      if (touched.current) setView(view.current);
      else fit();
      draw.current();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    return () => ro.disconnect();
  }, [fit, setView]);

  // ─── Drawing ────────────────────────────────────────────
  const [fonts, setFonts] = useState(0);
  const colours = useMemo(() => {
    const css = typeof window === "undefined" ? null : getComputedStyle(document.documentElement);
    const get = (name: string, fallback: string) => css?.getPropertyValue(name).trim() || fallback;
    return {
      ...CANVAS_COLORS,
      textSecondary: get("--text-secondary", CANVAS_COLORS.textPrimary),
      accentHover: get("--accent-hover", CANVAS_COLORS.accent),
      font: get("--font-chakra-petch", "sans-serif"),
    };
    // Read again with the map and the fonts: at the first render the stylesheet may not be there yet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, fonts]);
  /** Radar with its background, once per picture. */
  const backdrop = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = c.height = SIZE * 2;
    const g = c.getContext("2d");
    if (g && radar) drawZoneRadar(g, radar, map);
    return c;
  }, [radar, map]);
  /** Where the lower floor says it is one, beside it on the same picture. */
  const lowerSign = useMemo((): Pt | null => {
    const box = radarConfigFor(map)?.lower?.box;
    return box ? [box.x + box.w * 0.62, box.y + 12] : null;
  }, [map]);
  /** A suggestion's outline is the ground it would really get: inside the walls, without the zones that win over it. */
  const proposalPaths = useMemo(() => {
    if (!scene || typeof Path2D === "undefined") return [];
    const ids = new Map(scene.owners.flatMap((o, id) => (o.kind === "zone" ? [[o.zone.id, id] as const] : [])));
    return proposals.flatMap(({ proposal, ready }) => {
      const id = ids.get(proposalZoneId(proposal.id));
      const path = id !== undefined ? scene.pathOf(id) : ready ? null : polygonPath(proposal.points.map((p) => plane.toCanvas(p, plane.floorsOf(proposal.level)[0])));
      return path ? [{ proposal, ready, path }] : [];
    });
  }, [scene, proposals, plane]);
  /** The drawn zones, the same way: the stored shape may cross walls, the picture shows the ground it gets. */
  const zonePaths = useMemo(() => (scene ? scene.owners.flatMap((o, id) => (o.kind === "zone" && zones.some((z) => z.id === o.zone.id) ? (scene.pathOf(id) ?? []) : [])) : []), [scene, zones]);
  const zonePath = useCallback(
    (points: Pt[], level: string | undefined) => plane.floorsOf(level).map((f) => polygonPath(points.map((p) => plane.toCanvas(p, f)))),
    [plane]
  );

  const drawMap = (g: CanvasRenderingContext2D, v: View, dpr: number, points: Pt[] | null) => {
    const tone = side === "CT" ? colours.ct : colours.t;
    const px = 1 / v.s;
    g.setTransform(v.s * dpr, 0, 0, v.s * dpr, v.tx * dpr, v.ty * dpr);
    if (backdrop) {
      g.imageSmoothingQuality = "high";
      g.drawImage(backdrop, 0, 0, SIZE, SIZE);
    }
    g.lineJoin = "round";
    if (scene) {
      for (const area of scene.groups) {
        g.globalAlpha = 0.2;
        g.fillStyle = tone;
        g.fill(area.path, "evenodd");
      }
      g.strokeStyle = colours.textPrimary;
      g.lineWidth = px;
      g.globalAlpha = 0.26;
      for (const area of scene.names) g.stroke(area.path);
      // A drawn zone stands out from the game's own names by its line; where it is also the edge of a position, that line wins.
      g.strokeStyle = draft ? colours.textPrimary : colours.accentHover;
      g.lineWidth = 1.5 * px;
      g.globalAlpha = draft ? 0.6 : 1;
      for (const path of zonePaths) g.stroke(path);
      g.strokeStyle = tone;
      g.lineWidth = 2 * px;
      g.globalAlpha = 0.9;
      for (const area of scene.groups) g.stroke(area.path);
    }
    g.globalAlpha = 1;
    // Picked or pointed at.
    for (const [pick, alpha] of [
      [selected, 0.34],
      [samePick(hover.current, selected) || editing ? null : hover.current, 0.16],
    ] as const) {
      if (!pick || editing) continue;
      const lit = litOf(pick);
      const light = (path: Path2D, strength: number) => {
        g.globalAlpha = strength;
        g.fillStyle = colours.accent;
        g.fill(path, "evenodd");
        g.globalAlpha = strength * 2.4;
        g.strokeStyle = colours.accentHover;
        g.lineWidth = 2.5 * px;
        g.stroke(path);
      };
      for (const path of lit?.rest ?? []) light(path, alpha / 2);
      for (const path of lit?.paths ?? []) light(path, alpha);
    }
    g.globalAlpha = 1;
    if (!draft)
      for (const p of proposalPaths) {
        const on = selected?.kind === "proposal" && selected.id === p.proposal.id;
        g.globalAlpha = on ? 1 : 0.7;
        g.strokeStyle = colours.textPrimary;
        g.lineWidth = (on ? 2.5 : 1.25) * px;
        g.setLineDash(on ? [] : [6 * px, 5 * px]);
        g.stroke(p.path);
        g.setLineDash([]);
      }
    g.globalAlpha = 1;
    if (!draft) return;
    const stroke = gesture.current?.kind === "stroke" ? gesture.current : null;
    if (stroke) {
      if (overlay.current) g.drawImage(overlay.current, 0, 0);
      return;
    }
    if (!points || points.length < 3) return;
    const path = zonePath(points, draft.level);
    g.fillStyle = colours.accent;
    for (const p of path) {
      g.globalAlpha = 0.18;
      g.fill(p);
      g.globalAlpha = 1;
      g.strokeStyle = colours.accentHover;
      g.lineWidth = 2.5 * px;
      g.stroke(p);
    }
    if (scene?.draft && gesture.current?.kind !== "corner") {
      g.globalAlpha = 0.34;
      g.fill(scene.draft, "evenodd");
      g.globalAlpha = 1;
    }
  };

  const cornersOnCanvas = (points: Pt[]) => points.map((p) => plane.toCanvas(p, plane.floorsOf(draft?.level)[0]));

  const drawLabels = (g: CanvasRenderingContext2D, dpr: number, w: number, h: number, points: Pt[] | null) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineJoin = "round";
    const v = view.current;
    const small = w < 640;
    const at = ([x, y]: Pt): Pt => [x * v.s + v.tx, y * v.s + v.ty];
    /** `chip`: written next to its field, so on a plate of its own. */
    type Label = { text: string; font: string; colour: string; sub?: string; chip?: boolean };
    const requests: LabelRequest<Label>[] = [];
    const add = (text: string, spots: Pt[], px: number, weight: number, colour: string, extra: { must?: boolean; sub?: string; home?: (x: number, y: number) => boolean; once?: string } = {}) => {
      const { must, sub, home, once } = extra;
      const font = `${weight} ${px}px ${colours.font}`;
      g.font = font;
      const width = g.measureText(sub ? `${text} ${sub}` : text).width + 8;
      spots.forEach((s, i) => {
        const [x, y] = at(s);
        requests.push({
          item: { text, font, colour, sub },
          x,
          y,
          w: width,
          h: px + 6,
          must,
          home: home && ((sx, sy) => home((sx - v.tx) / v.s, (sy - v.ty) / v.s)),
          once: once && `${once}|${i}`,
        });
      });
    };
    const big = small ? 17 : 21;
    const plain = 13;
    const blocked: Box[] = [];
    const covered: Box[] = [[w - (zoomed ? 152 : 56), h - 56, w, h]];
    if (hint) covered.push([0, 0, w, small ? 56 : 44]);
    if (lowerSign) {
      // First, so no name lands on it.
      const text = `▼ ${t("calloutMap.lower")}`;
      g.font = `600 ${plain}px ${colours.font}`;
      add(text, [[lowerSign[0] + (g.measureText(text).width / 2 + 6) / v.s, lowerSign[1]]], plain, 600, colours.textSecondary, { must: true });
    }
    /** The name of what is picked or pointed at: on its own ground, else next to it. */
    const spotRequests = (name: string, spot: Spot, once: string, styles?: GroupLabel[]): LabelRequest<Label>[] => {
      const parts = scene?.groups.filter((a) => a.label === name) ?? [];
      const sites = scene && parts.length > 0 ? sitesOf(parts, ownerIdAt(scene.regions, spot.x, spot.y)) : "";
      const from = requests.length;
      for (const style of styles ?? (parts.length > 0 ? groupLabels(sites) : [besideLabel("")]))
        add(name, [[spot.x, spot.y]], style.big ? big : plain, 700, colours.textPrimary, { must: style.must, sub: style.sub, home: spot.home, once });
      const own = requests.splice(from);
      const last = own[own.length - 1];
      const [x0, y0] = at([spot.box[0], spot.box[1]]);
      const [x1, y1] = at([spot.box[2], spot.box[3]]);
      const chip = { ...last, must: true, item: { ...last.item, chip: true }, home: undefined, w: last.w + 6 };
      return [...own, ...besideSpots([x0, y0, x1, y1], chip.w, chip.h).map(([x, y]) => ({ ...chip, x, y }))];
    };
    /** A name stays on its own area. */
    const homeOf = (a: Area) => (x: number, y: number) => !!scene && a.ids.has(ownerIdAt(scene.regions, x, y));
    const edited = points && points.length >= 3 ? cornersOnCanvas(points) : null;
    // The edited name is large where it leaves the corners free, else beside the zone.
    if (edited && draft && draft.fields.name.trim()) requests.unshift(...spotRequests(draft.fields.name.trim(), polygonSpot(edited), "edited", [{ big: true, sub: "" }, { big: false, sub: "" }]));
    if (edited && tool === "corners") for (const p of edited.map(at)) blocked.push([p[0] - 9, p[1] - 9, p[0] + 9, p[1] + 9]);
    const lit = selected && !editing ? litOf(selected) : null;
    if (lit) requests.unshift(...lit.spots.flatMap((spot, i) => spotRequests(lit.name, spot, `picked:${i}`)));
    /** The picked name is already written on this ground. */
    const isLit = (label: string, p: { x: number; y: number }) => lit?.name === label && lit.spots.some((s) => p.x >= s.box[0] && p.x <= s.box[2] && p.y >= s.box[1] && p.y <= s.box[3]);
    if (scene) {
      const own = draft?.fields.name.trim();
      const drawn = new Set(zones.map((z) => z.name));
      const offered = new Set(draft ? [] : proposals.filter((p) => p.ready).map((p) => p.proposal.name));
      const groups = new Set(scene.groups.map((n) => n.label));
      // The small ones first: a big area has room to move its name out of their way.
      for (const label of new Set([...scene.groups].sort((a, b) => smallest(a) - smallest(b)).map((a) => a.label))) {
        if (label === own && edited) continue;
        const parts = scene.groups.filter((a) => a.label === label);
        // "Con" is written on Con itself, not on the Jungle that plays with it; with no room there ("Window"), on the biggest piece of the position.
        const named = scene.names.find((n) => n.label === label && n.anchors.length > 0);
        const area = named ?? parts[0];
        const pieces = parts.flatMap((part) => part.anchors.map((at) => ({ at, part }))).sort((p, q) => q.at.area - p.at.area);
        const floorOf = (p: { x: number; y: number }) => plane.toWorld([p.x, p.y]).level;
        const write = (p: Pt, style: GroupLabel, once: string, home?: Area) => add(label, [p], style.big ? big : plain, 700, colours.textPrimary, { sub: style.sub, must: style.must, home: home && homeOf(home), once });
        const sitesAt = (p: { x: number; y: number }) => sitesOf(parts, ownerIdAt(scene.regions, p.x, p.y));
        area.anchors.forEach((p, i) => {
          if (isLit(label, p)) return;
          const once = `group:${label}:${i}`;
          for (const style of groupLabels(sitesAt(p))) write([p.x, p.y], style, once, area);
          // Always named once on each floor, more often only where there is room.
          if (i > 0 && floorOf(p) === floorOf(area.anchors[0])) return;
          const other = named && pieces.find(({ at }) => floorOf(at) === floorOf(p));
          if (other) for (const style of groupLabels(sitesAt(other.at))) write([other.at.x, other.at.y], style, once, other.part);
          for (const [dx, dy] of BESIDE) write([p.x + dx / v.s, p.y + dy / v.s], besideLabel(sitesAt(p)), once);
        });
      }
      const rank = (a: Area) => (drawn.has(a.label) ? 2 : offered.has(a.label) ? 1 : 0);
      for (const a of [...scene.names].sort((x, y) => rank(y) - rank(x) || byLabelRank(x, y))) {
        if (groups.has(a.label) || (a.label === own && edited)) continue;
        // Drawn zones come first. A name with no room on its own ground is left out: it shows when picked or pointed at.
        const level = rank(a);
        const colour = level > 0 ? colours.textPrimary : colours.textSecondary;
        add(a.label, a.anchors.filter((p) => !isLit(a.label, p)).map((p) => [p.x, p.y]), plain, level === 2 ? 700 : 600, colour, { must: level === 2, home: homeOf(a) });
      }
    }
    const placed = placeLabels(requests, w, h, blocked, covered);
    // Pointed at and not named yet: the other names stay where they are.
    const pointed = editing || !hover.current || samePick(hover.current, selected) ? null : litOf(hover.current);
    pointed?.spots.forEach((spot, i) => {
      const [x0, y0] = at([spot.box[0], spot.box[1]]);
      const [x1, y1] = at([spot.box[2], spot.box[3]]);
      if (placed.some((l) => l.item.text === pointed.name && overlaps(l.box, [x0 - 24, y0 - 24, x1 + 24, y1 + 24]))) return;
      const wanted = spotRequests(pointed.name, spot, `pointed:${i}`);
      const free = placeLabels(wanted, w, h, blocked, [...covered, ...placed.map((l) => l.box)]);
      placed.push(...(free.length > 0 ? free : placeLabels(wanted, w, h, [], covered)));
    });
    for (const { item, x, y, box } of placed) {
      g.font = item.font;
      if (item.chip) {
        g.beginPath();
        g.roundRect(box[0], box[1], box[2] - box[0], box[3] - box[1], 4);
        g.fillStyle = colours.canvas;
        g.fill();
        g.lineWidth = 1;
        g.strokeStyle = colours.accentHover;
        g.stroke();
      }
      g.lineWidth = 4;
      g.strokeStyle = "rgba(8, 7, 13, 0.85)";
      const text = item.sub ? `${item.text} ${item.sub}` : item.text;
      g.strokeText(text, x, y);
      g.fillStyle = item.colour;
      g.fillText(text, x, y);
      if (item.sub) {
        // The site in the side's colour, over the same text.
        const from = x - g.measureText(text).width / 2 + g.measureText(`${item.text} `).width;
        g.textAlign = "left";
        g.fillStyle = colours.t;
        g.fillText(item.sub, from, y);
        g.textAlign = "center";
      }
    }
  };

  const drawHandles = (g: CanvasRenderingContext2D, dpr: number, v: View, points: Pt[], touch: boolean) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pts = cornersOnCanvas(points).map(([x, y]): Pt => [x * v.s + v.tx, y * v.s + v.ty]);
    const r = touch ? 8 : 5;
    const dot = (p: Pt, radius: number, fill: string, line: string, width: number) => {
      g.beginPath();
      g.arc(p[0], p[1], radius, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = width;
      g.strokeStyle = line;
      g.stroke();
    };
    if (points.length < MAX_CORNERS)
      pts.forEach((p, i) => {
        const n = pts[(i + 1) % pts.length];
        // Two handles closer than a finger: only the corners stay.
        if (Math.hypot(n[0] - p[0], n[1] - p[1]) >= (touch ? 56 : 30)) dot(midpoint(p, n), touch ? 5 : 4, colours.accentHover, colours.canvas, 1.5);
      });
    const active = gesture.current?.kind === "corner" ? gesture.current.index : corner;
    pts.forEach((p, i) => (i === active ? dot(p, r + 3, colours.accent, colours.textPrimary, 2.5) : dot(p, r, colours.textPrimary, colours.canvas, 2)));
  };

  draw.current = () => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;
    const { w, h } = size();
    const dpr = canvas.width / w;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = colours.canvas;
    g.fillRect(0, 0, canvas.width, canvas.height);
    const moving = gesture.current;
    const points = moving?.kind === "corner" ? moving.points : (draft?.points ?? null);
    drawMap(g, view.current, dpr, points);
    if (moving?.kind !== "corner") drawLabels(g, dpr, w, h, moving?.kind === "stroke" ? null : points);
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (draft && tool === "corners" && points && points.length >= 3) drawHandles(g, dpr, view.current, points, touch);
    // A finger hides the corner it drags: show it enlarged in the far top corner.
    if (moving?.kind === "corner" && moving.touch && moving.moved) {
      const [cx, cy] = cornersOnCanvas(moving.points)[moving.index];
      const v = view.current;
      const left = cx * v.s + v.tx > w / 2;
      const ox = left ? 8 : w - LOUPE - 8;
      const s = v.s * 2;
      g.save();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.beginPath();
      g.arc(ox + LOUPE / 2, 8 + LOUPE / 2, LOUPE / 2, 0, Math.PI * 2);
      g.fillStyle = colours.canvas;
      g.fill();
      g.clip();
      const lens = { s, tx: ox + LOUPE / 2 - cx * s, ty: 8 + LOUPE / 2 - cy * s };
      drawMap(g, lens, dpr, moving.points);
      drawHandles(g, dpr, lens, moving.points, false);
      g.restore();
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.beginPath();
      g.arc(ox + LOUPE / 2, 8 + LOUPE / 2, LOUPE / 2, 0, Math.PI * 2);
      g.lineWidth = 2;
      g.strokeStyle = colours.accent;
      g.stroke();
    }
    const at = cursor.current;
    if (draft && tool !== "corners" && at && moving?.kind !== "pinch") {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.beginPath();
      g.arc(at[0], at[1], brush, 0, Math.PI * 2);
      g.lineWidth = 3;
      g.strokeStyle = colours.canvas;
      g.stroke();
      g.lineWidth = 1.5;
      g.strokeStyle = tool === "eraser" ? colours.mistake : colours.textPrimary;
      g.stroke();
    }
  };
  useEffect(repaint);
  // The label font may arrive after the first drawing.
  useEffect(() => {
    const onFonts = () => setFonts((n) => n + 1);
    document.fonts?.addEventListener("loadingdone", onFonts);
    return () => document.fonts?.removeEventListener("loadingdone", onFonts);
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // ─── Painting ───────────────────────────────────────────
  const toMap = ([x, y]: Pt): Pt => [(x - view.current.tx) / view.current.s, (y - view.current.ty) / view.current.s];

  /** Redraw the changed part of the painted mask. */
  const showMask = (work: Mask, x0: number, y0: number, x1: number, y1: number) => {
    let c = overlay.current;
    if (!c) {
      c = document.createElement("canvas");
      c.width = c.height = SIZE;
      overlay.current = c;
    }
    const g = c.getContext("2d");
    const [ax, ay] = [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0))];
    const [w, h] = [Math.min(SIZE, Math.ceil(x1)) - ax, Math.min(SIZE, Math.ceil(y1)) - ay];
    if (!g || w <= 0 || h <= 0) return;
    const img = g.createImageData(w, h);
    const [r, gr, b] = [1, 3, 5].map((i) => parseInt(colours.accent.slice(i, i + 2), 16));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (work.data[(ay + y) * SIZE + ax + x]) {
          const i = (y * w + x) * 4;
          img.data[i] = r;
          img.data[i + 1] = gr;
          img.data[i + 2] = b;
          img.data[i + 3] = 140;
        }
    g.putImageData(img, ax, ay);
  };

  const beginStroke = (id: number, p: Pt) => {
    if (!draft) return;
    const value = tool === "eraser" ? 0 : 1;
    if (value === 0 && draft.points.length < 3) return;
    const at = toMap(p);
    const level = draft.points.length < 3 && draft.target.kind === "new" ? plane.toWorld(at).level : draft.level;
    const { floor, half } = floors.of(level);
    const prior = draft.points.map((q) => plane.toCanvas(q, plane.floorsOf(level)[0]));
    const work = polygonMask(prior, SIZE);
    const limit = props.walls ? (floor ?? half) : half;
    const radius = brush / view.current.s;
    if (value === 1 && plane.mode === "side" && plane.toWorld(at).level !== (level || "upper")) props.onNotice("floor");
    stamp(work, at[0], at[1], radius, value, limit);
    gesture.current = { kind: "stroke", id, work, value, level, last: at, floor: limit, prior, path: [at] };
    overlay.current?.getContext("2d")?.clearRect(0, 0, SIZE, SIZE);
    showMask(work, 0, 0, SIZE, SIZE);
  };

  const endStroke = (g: Extract<Gesture, { kind: "stroke" }>) => {
    if (!draft) return;
    const radius = brush / view.current.s;
    if (g.value === 1 && props.walls) {
      const reach = emptyMask(SIZE);
      stamp(reach, g.path[0][0], g.path[0][1], radius, 1);
      for (let i = 1; i < g.path.length; i++) stampLine(reach, g.path[i - 1], g.path[i], radius, 1);
      fillSlits(g.work, reach);
    }
    const result = maskToPolygon(g.work, g.prior, radius);
    if (!result) {
      // Everything erased, or a dab too small to be a zone.
      if (draft.points.length >= 3 && g.value === 0) props.onShape([], draft.level);
      return;
    }
    const points = result.corners.map((c): Pt => {
      if (c.prior >= 0) return draft.points[c.prior];
      const { point } = plane.toWorld(c.p);
      return [Math.round(point[0]), Math.round(point[1])];
    });
    if (result.dropped > 60) props.onNotice("piece");
    props.onShape(points, g.level);
  };

  const pickAt = (at: Pt): CalloutPick => {
    const { point, level } = plane.toWorld(at);
    // A drawn zone wins over a suggestion under it; suggestions left out are picked from the list only.
    const zone = zoneAt(zones, point[0], point[1], level);
    if (zone) return { kind: "zone", id: zone.id };
    const hit = proposals
      .filter(({ proposal, ready }) => ready && sameFloor(proposal.level, level) && insidePolygon(point[0], point[1], proposal.points))
      .sort((a, b) => zoneArea(a.proposal.points) - zoneArea(b.proposal.points))[0];
    if (hit) return { kind: "proposal", id: hit.proposal.id };
    const owner = scene && ownerAt(scene, at);
    const place: CalloutPick = owner?.kind === "place" ? { kind: "place", raw: owner.place.raw } : null;
    return place && litOf(place) ? place : null;
  };

  // ─── Pointers ───────────────────────────────────────────
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const rect = boxRef.current!.getBoundingClientRect();
    return [e.clientX - rect.left - boxRef.current!.clientLeft, e.clientY - rect.top - boxRef.current!.clientTop];
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (pointers.current.size === 2) {
      // A second finger means zoom: the stroke or corner it started is dropped.
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: "pinch", dist: Math.hypot(a[0] - b[0], a[1] - b[1]), mid: midpoint(a, b) };
      cursor.current = null;
      repaint();
      return;
    }
    if (pointers.current.size > 2 || gesture.current?.kind === "pinch") return;
    props.onNotice(null);
    if (editing && e.button === 0 && tool !== "corners") {
      cursor.current = p;
      beginStroke(e.pointerId, p);
    } else if (editing && e.button === 0 && draft && draft.points.length >= 3) {
      const touch = e.pointerType !== "mouse";
      const pts = cornersOnCanvas(draft.points).map(([x, y]): Pt => [x * view.current.s + view.current.tx, y * view.current.s + view.current.ty]);
      const hit = handleAt(pts, p[0], p[1], touch ? 22 : 12);
      if (hit?.kind === "corner") {
        gesture.current = { kind: "corner", id: e.pointerId, index: hit.index, points: draft.points, moved: false, touch };
        props.onCorner(hit.index);
      } else if (hit && draft.points.length >= MAX_CORNERS) {
        props.onNotice("corners");
      } else if (hit) {
        const { point } = plane.toWorld(toMap(p));
        const points = [...draft.points];
        points.splice(hit.index + 1, 0, [Math.round(point[0]), Math.round(point[1])]);
        gesture.current = { kind: "corner", id: e.pointerId, index: hit.index + 1, points, moved: true, touch };
        props.onCorner(hit.index + 1);
      } else {
        props.onCorner(null);
        gesture.current = { kind: "pan", id: e.pointerId, moved: false, pick: false };
      }
    } else {
      gesture.current = { kind: "pan", id: e.pointerId, moved: false, pick: !editing && e.button === 0 };
    }
    repaint();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = local(e);
    const prev = pointers.current.get(e.pointerId);
    const g = gesture.current;
    if (e.pointerType === "mouse" || prev) cursor.current = editing ? p : null;
    if (!prev) {
      if (!editing && e.pointerType === "mouse") {
        const pick = pickAt(toMap(p));
        if (samePick(pick, hover.current)) return;
        hover.current = pick;
        e.currentTarget.style.cursor = pick ? "pointer" : "";
      }
      repaint();
      return;
    }
    if (g?.kind === "pinch") {
      pointers.current.set(e.pointerId, p);
      const [a, b] = [...pointers.current.values()];
      if (!b) return;
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const mid = midpoint(a, b);
      const v = view.current;
      const min = fitScale();
      const s = Math.min(min * MAX_ZOOM, Math.max(min, (v.s * dist) / Math.max(1, g.dist)));
      touched.current = true;
      setView({ s, tx: mid[0] - ((g.mid[0] - v.tx) * s) / v.s, ty: mid[1] - ((g.mid[1] - v.ty) * s) / v.s });
      gesture.current = { kind: "pinch", dist, mid };
      return;
    }
    if (g?.kind === "stroke" && g.id === e.pointerId) {
      pointers.current.set(e.pointerId, p);
      const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
      const radius = brush / view.current.s;
      for (const m of events.length > 0 ? events : [e.nativeEvent]) {
        const at = toMap(local(m));
        stampLine(g.work, g.last, at, radius, g.value, g.floor);
        showMask(g.work, Math.min(at[0], g.last[0]) - radius - 1, Math.min(at[1], g.last[1]) - radius - 1, Math.max(at[0], g.last[0]) + radius + 2, Math.max(at[1], g.last[1]) + radius + 2);
        g.last = at;
        g.path.push(at);
      }
    } else if (g?.kind === "corner" && g.id === e.pointerId) {
      const start = prev;
      // The first pointer position stays in the map until the finger clearly moves.
      if (!g.moved && Math.hypot(p[0] - start[0], p[1] - start[1]) < 4) return;
      g.moved = true;
      const { point } = plane.toWorld(toMap(p));
      g.points = g.points.map((q, i) => (i === g.index ? [Math.round(point[0]), Math.round(point[1])] : q));
    } else if (g?.kind === "pan" && g.id === e.pointerId) {
      if (!g.moved && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < TAP_SLOP) return;
      g.moved = true;
      pointers.current.set(e.pointerId, p);
      if (view.current.s > fitScale() * 1.01) {
        touched.current = true;
        setView({ ...view.current, tx: view.current.tx + p[0] - prev[0], ty: view.current.ty + p[1] - prev[1] });
      }
    }
    repaint();
  };

  const finish = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    if (g?.kind === "pinch") {
      if (pointers.current.size === 0) gesture.current = null;
      repaint();
      return;
    }
    gesture.current = null;
    if (e.pointerType !== "mouse") cursor.current = null;
    if (!cancelled && g?.kind === "stroke") endStroke(g);
    else if (!cancelled && g?.kind === "corner" && g.moved && draft) {
      if (isSimple(g.points)) props.onShape(g.points, draft.level);
      else {
        props.onNotice("crossed");
        props.onCorner(null);
      }
    } else if (!cancelled && g?.kind === "pan" && !g.moved && g.pick) {
      const pick = pickAt(toMap(local(e)));
      onPick(samePick(pick, selected) ? null : pick);
    }
    repaint();
  };

  // Ctrl/⌘ + wheel (and a trackpad pinch) zooms; while editing the plain wheel does too.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!editing && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [editing, zoomAt]);

  const zoomMiddle = (factor: number) => {
    const { w, h } = size();
    zoomAt(factor, w / 2, h / 2);
  };
  const [x0, y0, x1, y1] = floors.box;
  const aspect = Math.min(2.2, Math.max(0.9, (x1 - x0) / (y1 - y0)));

  return (
    <div
      ref={boxRef}
      data-testid="callout-map"
      className={cn(
        "relative w-full select-none overflow-hidden bg-[var(--canvas)]",
        editing && (tool === "corners" ? "cursor-default" : "cursor-none"),
        !editing && zoomed && "cursor-grab",
        className
      )}
      style={{ touchAction: editing || zoomed ? "none" : "pan-y", ["--map-aspect" as string]: aspect }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e, false)}
      onPointerCancel={(e) => finish(e, true)}
      onPointerLeave={() => {
        cursor.current = null;
        hover.current = null;
        repaint();
      }}
      onContextMenu={(e) => editing && e.preventDefault()}
    >
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 h-full w-full" />
      {hint && (
        <p role="status" className="pointer-events-none absolute left-2 top-2 max-w-[calc(100%-16px)] rounded-lg border border-[var(--border)] bg-[var(--glass-bg)] px-3 py-1.5 text-[13px] text-[var(--text-primary)] backdrop-blur-md">
          {hint}
        </p>
      )}
      <div className="absolute bottom-2 right-2 flex cursor-default gap-1">
        {zoomed && (
          <>
            <ZoomButton label={t("calloutMap.wholeMap")} onClick={fit}>
              <Maximize2 className="h-4 w-4" aria-hidden />
            </ZoomButton>
            <ZoomButton label={t("calloutMap.zoomOut")} onClick={() => zoomMiddle(1 / 1.6)}>
              <Minus className="h-4 w-4" aria-hidden />
            </ZoomButton>
          </>
        )}
        <ZoomButton label={t("calloutMap.zoomIn")} onClick={() => zoomMiddle(1.6)}>
          <Plus className="h-4 w-4" aria-hidden />
        </ZoomButton>
      </div>
    </div>
  );
}

function ZoomButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--glass-bg)] text-[var(--text-secondary)] backdrop-blur-md transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)]"
    >
      {children}
    </button>
  );
}
