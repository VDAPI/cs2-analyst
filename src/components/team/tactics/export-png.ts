import { pageFont } from "@/lib/canvas/board-draw";
import { CANVAS_COLORS } from "@/lib/canvas/palette";
import type { RadarConfig } from "@/lib/canvas/radar";
import { clockText, type BoardSide, type BoardStep } from "@/lib/team/board";
import type { BoardPlace } from "@/lib/team/board-place-name";
import { paintBoard } from "./board-stage";

const HEAD = 84;

/** One step as a picture: the drawn part of the map, the tactic's name, the step and its clock above it. */
export async function downloadStep({ config, mapName, steps, step, ours, places, title }: { config: RadarConfig | null; mapName: string; steps: BoardStep[]; step: number; ours: BoardSide | null; places: BoardPlace[]; title: string }): Promise<boolean> {
  const size = 1800;
  const c = config?.content ?? { x: 0, y: 0, w: 1024, h: 1024 };
  const k = size / 1024;
  const box = { x: c.x * k - 20, y: c.y * k - 20, w: c.w * k + 40, h: c.h * k + 40 };
  const canvas = document.createElement("canvas");
  canvas.width = box.w;
  canvas.height = box.h + HEAD;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const radar = config && (await new Promise<HTMLImageElement | null>((done) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = config.radarImage;
  }));
  ctx.fillStyle = CANVAS_COLORS.canvas;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(-box.x, HEAD - box.y);
  paintBoard(ctx, { config, mapName, radar, steps, step, ours, places, size, ui: 1.9, visible: box });
  ctx.restore();

  const s = steps[step];
  ctx.fillStyle = CANVAS_COLORS.surface1;
  ctx.fillRect(0, 0, canvas.width, HEAD);
  ctx.textBaseline = "middle";
  ctx.fillStyle = CANVAS_COLORS.textPrimary;
  ctx.font = `700 38px ${pageFont("display")}`;
  ctx.fillText(title, 28, HEAD / 2, canvas.width * 0.6);
  ctx.textAlign = "right";
  ctx.font = `600 32px ${pageFont("mono")}`;
  ctx.fillStyle = CANVAS_COLORS.textSecondary;
  ctx.fillText([s.clock != null && clockText(s.clock), s.name || String(step + 1)].filter(Boolean).join("  "), canvas.width - 28, HEAD / 2, canvas.width * 0.35);

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) return false;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${title.replace(/[^\p{L}\p{N}-]+/gu, "_")}-${step + 1}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return true;
}
