"use client";

import { useEffect, useRef } from "react";
import type { RenderClip } from "@/components/clips/clip-film";
import type { ClipRange } from "@/lib/clips/range";
import { playhead } from "@/stores/replay-player";

const MAX_DPR = 2;

/** The film itself, on the same moment as the big map. */
export function FilmPreview({ render, range, label, pulse }: { render: RenderClip; range: ClipRange; label: string; pulse: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = ref.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    let drawn = "";
    let raf = requestAnimationFrame(function step() {
      raf = requestAnimationFrame(step);
      const width = el.clientWidth;
      const size = Math.round(width * Math.min(MAX_DPR, window.devicePixelRatio || 1));
      const tick = Math.min(range.to, Math.max(range.from, playhead()));
      const key = `${size} ${tick}`;
      // Hidden (a phone) or nothing moved.
      if (size === 0 || key === drawn) return;
      drawn = key;
      if (el.width !== size) el.width = el.height = size;
      render(ctx, size, tick, { layout: width, pulse });
    });
    return () => cancelAnimationFrame(raf);
  }, [render, range, pulse]);

  return <canvas ref={ref} role="img" aria-label={label} className="block aspect-square w-full bg-[var(--canvas)]" />;
}
