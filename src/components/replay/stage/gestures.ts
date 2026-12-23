/**
 * Pointer and wheel gestures of the map: one finger pans or taps, two fingers
 * pan and zoom, the wheel zooms at the cursor. A tool may take over the
 * one-finger drag; a second finger always gives the map back.
 */
export interface GestureTarget {
  /** True = a tool takes this drag. */
  toolDown: (x: number, y: number) => boolean;
  toolMove: (x: number, y: number) => void;
  toolUp: (x: number, y: number) => void;
  toolCancel: () => void;
  pan: (dx: number, dy: number) => void;
  zoom: (factor: number, x: number, y: number) => void;
  tap: (x: number, y: number) => void;
  /** Mouse moving with no button held. */
  hover: (x: number, y: number) => void;
}

/** Movement below this is still a tap, CSS pixels. */
const TAP_SLOP = 6;

export function attachGestures(el: HTMLElement, target: GestureTarget): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: "none" | "tap" | "pan" | "tool" | "pinch" = "none";
  let start = { x: 0, y: 0 };

  const at = (e: MouseEvent) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const pair = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  };

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    const p = at(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      start = p;
      mode = target.toolDown(p.x, p.y) ? "tool" : "tap";
    } else if (pointers.size === 2) {
      if (mode === "tool") target.toolCancel();
      mode = "pinch";
    }
  };

  const move = (e: PointerEvent) => {
    const p = at(e);
    const prev = pointers.get(e.pointerId);
    if (!prev) {
      if (e.pointerType === "mouse") target.hover(p.x, p.y);
      return;
    }
    if (mode === "pinch") {
      if (pointers.size < 2) return;
      const before = pair();
      pointers.set(e.pointerId, p);
      const now = pair();
      target.pan(now.x - before.x, now.y - before.y);
      target.zoom(now.d / before.d, now.x, now.y);
      return;
    }
    pointers.set(e.pointerId, p);
    if (mode === "tool") {
      target.toolMove(p.x, p.y);
    } else if (mode === "tap" && Math.hypot(p.x - start.x, p.y - start.y) > TAP_SLOP) {
      mode = "pan";
      target.pan(p.x - start.x, p.y - start.y);
    } else if (mode === "pan") {
      target.pan(p.x - prev.x, p.y - prev.y);
    }
  };

  const end = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    const p = at(e);
    if (mode === "tool") {
      if (e.type === "pointerup") target.toolUp(p.x, p.y);
      else target.toolCancel();
      mode = "none";
    } else if (mode === "tap" && e.type === "pointerup") {
      target.tap(p.x, p.y);
    }
    // One finger left after a pinch goes on panning.
    mode = pointers.size === 1 && (mode === "pinch" || mode === "pan") ? "pan" : pointers.size === 0 ? "none" : mode;
  };

  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = at(e);
    const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    // Trackpad pinch arrives as ctrl + wheel with small deltas.
    const delta = Math.max(-240, Math.min(240, e.deltaY * lines)) * (e.ctrlKey ? 0.01 : 0.0022);
    target.zoom(Math.exp(-delta), p.x, p.y);
  };

  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("wheel", wheel, { passive: false });
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", end);
    el.removeEventListener("pointercancel", end);
    el.removeEventListener("wheel", wheel);
  };
}
