/**
 * The leader's pointer over the map's canvas. A mouse points all the time. A
 * finger points after resting HOLD_MS in one place: then the map lets go of it
 * (it would pan), and it pans as usual again with the next touch. No React.
 */
const HOLD_MS = 350;
/** The same as the map's own tap (gestures.ts): anything more is a drag. */
const SLOP = 6;

export interface PointerTarget {
  /** The pencil has the pointer: a finger draws, it doesn't point. */
  busy: () => boolean;
  /** Canvas pixels. `held`: a finger that points. */
  move: (x: number, y: number, held: boolean) => void;
  release: () => void;
}

export interface PointerTracker {
  stop: () => void;
}

export function trackPointer(canvas: HTMLCanvasElement, target: PointerTarget): PointerTracker {
  let touch: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> | null } | null = null;

  const report = (clientX: number, clientY: number, held: boolean) => {
    const r = canvas.getBoundingClientRect();
    if (r.width && r.height) target.move(((clientX - r.left) / r.width) * canvas.width, ((clientY - r.top) / r.height) * canvas.height, held);
  };
  const forget = () => {
    if (!touch) return;
    if (touch.timer) clearTimeout(touch.timer);
    else target.release();
    touch = null;
  };

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return;
    // A second finger zooms the map.
    if (touch || !e.isPrimary || target.busy()) return forget();
    const mine = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: null as ReturnType<typeof setTimeout> | null };
    mine.timer = setTimeout(() => {
      mine.timer = null;
      // The map's gestures end here, without a tap; this finger is ours now.
      canvas.dispatchEvent(new PointerEvent("pointercancel", { pointerId: mine.id, pointerType: e.pointerType }));
      report(mine.x, mine.y, true);
    }, HOLD_MS);
    touch = mine;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return report(e.clientX, e.clientY, false);
    if (e.pointerId !== touch?.id) return;
    if (!touch.timer) report(e.clientX, e.clientY, true);
    else if (Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > SLOP) forget();
  };
  const end = (e: PointerEvent) => {
    if (e.isTrusted && e.pointerId === touch?.id) forget();
  };

  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  return {
    stop: () => {
      forget();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", end);
      canvas.removeEventListener("pointercancel", end);
    },
  };
}
