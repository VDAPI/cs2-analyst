"use client";

import { useMemo, useRef, useState } from "react";
import { hitBoardItem, moveBoardItem, spreadTokens, tokenGap } from "@/lib/canvas/board-draw";
import {
  MAX_ITEMS,
  addPlayer,
  movePlayer,
  newItemId,
  playerIn,
  q,
  removeItem,
  setWay,
  simplifyStroke,
  type BoardColor,
  type BoardItem,
  type BoardNade,
  type BoardPlayer,
  type BoardSide,
  type BoardStep,
  type BoardUtility,
  type XY,
} from "@/lib/team/board";
import type { StageInput } from "./board-stage";
import type { BoardDoc } from "./use-board-doc";

export type Tool = "select" | "way" | "nade" | "player" | "draw" | "text";

interface ToolsOptions {
  step: number;
  /** The document as it is now, also in the middle of a gesture. */
  current: () => BoardDoc;
  change: (patch: Partial<BoardDoc>, opts?: { key?: string; before?: BoardDoc }) => boolean;
  preview: (steps: BoardStep[]) => void;
  /** Radar scale: world units → board coordinates. */
  unitNorm: number;
  newText: string;
  onFull: () => void;
}

type Gesture =
  | { kind: "move"; id: string; start: XY; before: BoardDoc; moved: boolean }
  | { kind: "stroke"; points: XY[]; by?: string; side?: BoardSide }
  | { kind: "text" }
  | { kind: "throw"; by?: BoardPlayer; start: XY; moved: boolean };

const at = ([x, y]: XY): XY => [q(x), q(y)];
const wayColor = (side: BoardSide | null): BoardColor => (side === "CT" ? "ct" : side === "T" ? "t" : "white");

/** The drawing tools: turns pointer gestures on the stage into changes of the open step. */
export function useTools({ step, current, change, preview, unitNorm, newText, onFull }: ToolsOptions) {
  const [tool, setTool] = useState<Tool>("select");
  const [nade, setNade] = useState<BoardUtility>("SMOKE");
  const [playerSide, setPlayerSide] = useState<BoardSide | null>(null);
  /** Of drawings and texts; a way has its side's color. */
  const [color, setColor] = useState<BoardColor>("lime");
  const [dashed, setDashed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** The text or name of the selected item is being typed. */
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState<BoardItem | null>(null);
  const gesture = useRef<Gesture | null>(null);

  const select = (id: string | null) => {
    setSelectedId(id);
    setRenaming(false);
  };
  /** New players join the other side unless told: our five are there from the start. */
  const joins = (): BoardSide => playerSide ?? (current().side === "CT" ? "T" : "CT");

  const input = useMemo((): StageInput => {
    const items = () => current().data.steps[step]?.items ?? [];
    const patch = (steps: BoardStep[], opts?: { key?: string; before?: BoardDoc }) => change({ data: { ...current().data, steps } }, opts);
    const freshId = () => newItemId(current().data.steps.flatMap((s) => s.items.map((i) => i.id)));
    const append = (item: BoardItem) => patch(current().data.steps.map((s, i) => (i === step ? { ...s, items: [...s.items, item] } : s)));
    /** What is under the finger as it is drawn: crowded tokens stand apart. `tol` is 20 px. */
    const itemAt = ([x, y]: XY, tol: number, kind?: BoardItem["kind"]) =>
      hitBoardItem(spreadTokens(items(), tokenGap(20 / tol)).filter((i) => !kind || i.kind === kind), x, y, tol, unitNorm);
    const playerAt = (p: XY, tol: number) => {
      const hit = itemAt(p, tol, "player");
      return hit ? playerIn(current().data.steps[step], hit.id) : undefined;
    };
    const full = () => {
      if (items().length < MAX_ITEMS) return false;
      onFull();
      return true;
    };

    const stroke = (g: Extract<Gesture, { kind: "stroke" }>, points: XY[], id: string): BoardItem =>
      tool === "draw" ? { id, kind: "line", color, points } : { id, kind: "arrow", points, color: wayColor(g.side ?? current().side), ...(dashed ? { dashed: true } : {}), ...(g.by ? { by: g.by } : {}) };
    const nadeAt = (p: XY, by?: string): BoardNade => ({ id: "draft", kind: "util", type: nade, x: p[0], y: p[1], ...(by ? { by } : {}) });

    return {
      grabs: (p, tol) => tool !== "select" || !!itemAt(p, tol),
      down: (raw, tol) => {
        const p = at(raw);
        if (tool === "select") {
          const hit = itemAt(p, tol);
          select(hit?.id ?? null);
          if (!hit) return false;
          gesture.current = { kind: "move", id: hit.id, start: p, before: current(), moved: false };
          return true;
        }
        if (tool === "way" || tool === "draw") {
          const who = tool === "way" ? playerAt(p, tol) : undefined;
          gesture.current = { kind: "stroke", points: [who ? [who.x, who.y] : p], ...(who ? { by: who.id, side: who.side } : {}) };
          if (who) select(who.id);
          return true;
        }
        if (tool === "nade") {
          const who = playerAt(p, tol);
          gesture.current = { kind: "throw", by: who, start: p, moved: false };
          if (who) select(who.id);
          return true;
        }
        if (tool === "text") {
          gesture.current = { kind: "text" };
          return true;
        }
        if (!full()) {
          const id = freshId();
          const side = joins();
          const used = new Set(items().flatMap((i) => (i.kind === "player" && i.side === side ? [i.label] : [])));
          let n = 1;
          while (used.has(String(n))) n++;
          patch(addPlayer(current().data.steps, step, { id, kind: "player", side, label: String(n), x: p[0], y: p[1] }));
          select(id);
        }
        return true;
      },
      move: (raw) => {
        const g = gesture.current;
        const p = at(raw);
        if (!g || g.kind === "text") return;
        if (g.kind === "stroke") {
          g.points.push(p);
          setDraft(stroke(g, [...g.points], "draft"));
          return;
        }
        const [dx, dy] = [p[0] - g.start[0], p[1] - g.start[1]];
        if (!g.moved && Math.hypot(dx, dy) < 0.006) return;
        g.moved = true;
        if (g.kind === "throw") return setDraft(nadeAt(p, g.by?.id));
        const steps = g.before.data.steps;
        const item = steps[step].items.find((i) => i.id === g.id);
        // A player's arrow is tied to him; it is drawn anew, not dragged away.
        if (!item || (item.kind === "arrow" && item.by)) return;
        if (item.kind === "player") return preview(movePlayer(steps, step, item.id, item.x + dx, item.y + dy));
        preview(steps.map((s, i) => (i === step ? { ...s, items: s.items.map((it) => (it.id === g.id ? moveBoardItem(it, dx, dy) : it)) } : s)));
      },
      up: (raw) => {
        const g = gesture.current;
        gesture.current = null;
        setDraft(null);
        if (!g) return;
        const p = at(raw);
        if (g.kind === "move") {
          if (g.moved) patch(current().data.steps, { before: g.before });
          return;
        }
        if (g.kind === "text") {
          // On release: the press itself would take the focus back from the field.
          if (full()) return;
          const id = freshId();
          append({ id, kind: "text", color, text: newText, x: p[0], y: p[1] });
          setTool("select");
          setSelectedId(id);
          setRenaming(true);
          return;
        }
        if (g.kind === "throw") {
          // A tap on a player picks who throws; the next tap is where it lands.
          if (g.by && !g.moved) return;
          if (full()) return;
          const chosen = selectedId ? playerIn(current().data.steps[step], selectedId)?.id : undefined;
          const by = g.by?.id ?? chosen;
          const id = freshId();
          append({ ...nadeAt(p, by), id });
          // Nobody throws it yet: the bar next to it asks who.
          if (!by) select(id);
          return;
        }
        const points = simplifyStroke([...g.points, p]);
        const [a, b] = [points[0], points[points.length - 1]];
        if (points.length < 2 || (points.length === 2 && Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.012) || full()) return;
        const item = stroke(g, points, freshId());
        if (item.kind === "arrow" && item.by) patch(setWay(current().data.steps, step, { ...item, by: item.by }));
        else append(item);
      },
      cancel: () => {
        const g = gesture.current;
        gesture.current = null;
        setDraft(null);
        if (g?.kind === "move" && g.moved) preview(g.before.data.steps);
      },
    };
    // `select` and `joins` only wrap state setters and values listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, nade, playerSide, color, dashed, selectedId, step, current, change, preview, unitNorm, newText, onFull]);

  const remove = () => {
    if (!selectedId) return;
    const { data } = current();
    change({ data: { ...data, steps: removeItem(data.steps, step, selectedId) } });
    select(null);
  };

  return {
    tool,
    pick: (next: Tool) => {
      setTool(next);
      // With these two the selected player is who throws or goes.
      const player = selectedId && playerIn(current().data.steps[step], selectedId);
      if (!player || (next !== "nade" && next !== "way")) select(null);
    },
    nade,
    pickNade: (type: BoardUtility) => {
      setNade(type);
      setTool("nade");
    },
    playerSide: joins(),
    setPlayerSide,
    color,
    setColor,
    dashed,
    setDashed,
    selectedId,
    select,
    renaming,
    setRenaming,
    draft,
    remove,
    input,
  };
}

export type Tools = ReturnType<typeof useTools>;
