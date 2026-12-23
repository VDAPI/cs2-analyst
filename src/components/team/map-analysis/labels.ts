import type { RadarCrop } from "@/lib/studio/radar-crop";
import type { XY } from "@/lib/team/play-map";

export type LabelSide = "right" | "left" | "bottom" | "top";
interface LabelBox {
  at: XY;
  w: number;
  h: number;
  r: number;
}

type Rect = [number, number, number, number];
const hit = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/**
 * A place for every label that has a free one, null for the rest: names are
 * context here, so one that would cover a mark or another name is left out.
 * The first label always gets a place. `at` = the point its side hangs on.
 */
export function freeLabels(labels: LabelBox[], crop: RadarCrop, busy: XY[]): Array<{ at: XY; side: LabelSide } | null> {
  const frame: Rect = [crop.x, crop.y, crop.x + crop.w, crop.y + crop.h];
  const dots = labels.map(({ at: [x, y], r }): Rect => [x - r, y - r, x + r, y + r]);
  const placed: Rect[] = [];
  return labels.map(({ at: [x, y], w, h, r }, i) => {
    const gap = r + h * 0.3;
    const options: Array<{ side: LabelSide; at: XY; box: Rect }> = [
      { side: "top", at: [x, y - gap], box: [x - w / 2, y - gap - h, x + w / 2, y - gap] },
      { side: "right", at: [x + gap, y], box: [x + gap, y - h / 2, x + gap + w, y + h / 2] },
      { side: "left", at: [x - gap, y], box: [x - gap - w, y - h / 2, x - gap, y + h / 2] },
      { side: "bottom", at: [x, y + gap], box: [x - w / 2, y + gap, x + w / 2, y + gap + h] },
    ];
    const cost = ({ box: b }: (typeof options)[number]) => {
      const outside = b[0] < frame[0] || b[1] < frame[1] || b[2] > frame[2] || b[3] > frame[3];
      return (outside ? 100 : 0) + dots.filter((d, j) => j !== i && hit(d, b)).length + placed.filter((p) => hit(p, b)).length * 10 + busy.filter((p) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]).length;
    };
    const best = options.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    if (i > 0 && cost(best) > 0) return null;
    placed.push(best.box);
    return { at: best.at, side: best.side };
  });
}
