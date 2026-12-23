/**
 * Calls back once the current animation frame is done, when the playhead
 * stands exactly at the frame's time `ts` (performance clock). Reading it any
 * other moment is off by up to a frame, 50 ms on a slow machine.
 */
export function afterFrame(cb: (ts: number) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const raf = requestAnimationFrame((ts) => {
    timer = setTimeout(() => cb(ts));
  });
  return () => {
    cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
  };
}
