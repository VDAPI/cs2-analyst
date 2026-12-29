/**
 * The leader's pointer over the map's canvas. A mouse points all the time. A
 * finger points after resting HOLD_MS in one place: then the map lets go of it
 * (it would pan), and it pans as usual again with the next touch. No React.
 */
const HOLD_MS = 350;
/** The same as the map's own tap (gestures.ts): anything more is a drag. */
const SLOP = 6;
/** A finger that points at one place says so again this often, or its mark would fade. */
const REPEAT_MS = 1_000;

export interface PointerTarget {
  /** The pencil has the pointer: a finger draws, it doesn't point. */
  busy: () => boolean;
  /** Canvas pixels. `held`: a finger that points. */
  move: (x: number, y: number, held: boolean) => void;
  release: () => void;
  /** The mouse left the map. */
  leave: () => void;
}

export interface PointerTracker {
  stop: () => void;
}

interface Touch {
  id: number;
  x: number;
  y: number;
  /** Runs until the finger has rested long enough to point. */
  timer: ReturnType<typeof setTimeout> | null;
  repeat: ReturnType<typeof setInterval> | null;
}

export function trackPointer(canvas: HTMLCanvasElement, target: PointerTarget): PointerTracker {
  let touch: Touch | null = null;

  const report = (clientX: number, clientY: number, held: boolean) => {
    const r = canvas.getBoundingClientRect();
    if (r.width && r.height) target.move(((clientX - r.left) / r.width) * canvas.width, ((clientY - r.top) / r.height) * canvas.height, held);
  };
  const forget = () => {
    if (!touch) return;
    if (touch.timer) clearTimeout(touch.timer);
    else target.release();
    if (touch.repeat) clearInterval(touch.repeat);
    touch = null;
  };

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return;
    // A second finger zooms the map.
    if (touch || !e.isPrimary || target.busy()) return forget();
    const mine: Touch = { id: e.pointerId, x: e.clientX, y: e.clientY, timer: null, repeat: null };
    mine.timer = setTimeout(() => {
      mine.timer = null;
      // The map's gestures end here, without a tap; this finger is ours now.
      canvas.dispatchEvent(new PointerEvent("pointercancel", { pointerId: mine.id, pointerType: e.pointerType }));
      report(mine.x, mine.y, true);
      mine.repeat = setInterval(() => report(mine.x, mine.y, true), REPEAT_MS);
    }, HOLD_MS);
    touch = mine;
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === "mouse") return report(e.clientX, e.clientY, false);
    if (e.pointerId !== touch?.id) return;
    if (!touch.timer) {
      touch.x = e.clientX;
      touch.y = e.clientY;
      report(touch.x, touch.y, true);
    } else if (Math.hypot(e.clientX - touch.x, e.clientY - touch.y) > SLOP) forget();
  };
  const leave = (e: PointerEvent) => {
    if (e.pointerType === "mouse") target.leave();
  };
  const end = (e: PointerEvent) => {
    if (e.isTrusted && e.pointerId === touch?.id) forget();
  };

  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  return {
    stop: () => {
      forget();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", leave);
      canvas.removeEventListener("pointerup", end);
      canvas.removeEventListener("pointercancel", end);
    },
  };
}
