/** Replay stage: camera maths and which mistake is marked on the map. No demo file or browser needed. */
import assert from "node:assert/strict";
import { FULL_MAP, MAX_ZOOM, cameraOf, clampView, panBy, wholeMap, zoomAt } from "../src/components/replay/stage/camera";
import { mistakeAt } from "../src/components/replay/stage/mistake";
import type { FindingView } from "../src/lib/findings/view";

const content = { x: 112, y: 159, w: 824, h: 702 };
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a} vs ${b}`);

for (const size of [{ w: 960, h: 700 }, { w: 360, h: 316 }, { w: 1200, h: 500 }]) {
  // The whole map: all of the drawing is on screen, centred.
  const all = clampView(wholeMap(content), size, content);
  const cam = cameraOf(all, size, content);
  assert.ok(content.x * cam.scale + cam.tx >= 0 && content.y * cam.scale + cam.ty >= 0);
  assert.ok((content.x + content.w) * cam.scale + cam.tx <= size.w && (content.y + content.h) * cam.scale + cam.ty <= size.h);

  // Zooming keeps the point under the cursor (well inside the map) in place.
  const px = size.w / 2 + 20;
  const py = size.h / 2 - 15;
  const stageX = (px - cam.tx) / cam.scale;
  const stageY = (py - cam.ty) / cam.scale;
  const close = zoomAt(all, size, content, 5, px, py);
  const cam2 = cameraOf(close, size, content);
  near(stageX * cam2.scale + cam2.tx, px, "cursor x");
  near(stageY * cam2.scale + cam2.ty, py, "cursor y");

  // Limits: never out of range, never past the edge, dragging to the end stops there.
  assert.equal(zoomAt(all, size, content, 1000, px, py).zoom, MAX_ZOOM);
  assert.equal(zoomAt(close, size, content, 0.001, px, py).zoom, 1);
  const edge = panBy(close, size, content, 1e6, 1e6);
  assert.deepEqual(panBy(edge, size, content, 50, 50), edge);
  // Dragging moves the map with the finger.
  const moved = panBy(close, size, content, -10, -8);
  near((close.cx - moved.cx) * cam2.scale, -10, "pan x");
}
// Not laid out yet (0 × 0) must not break the numbers.
assert.ok(Number.isFinite(clampView(wholeMap(FULL_MAP), { w: 0, h: 0 }, FULL_MAP).cx));

const f = (id: string, steamId: string, tick: number) => ({ id, steamId, tick }) as FindingView;
const list = [f("a", "me", 1000), f("b", "me", 1100), f("c", "mate", 1010)];
assert.equal(mistakeAt(list, 1020, null, null), null, "nobody selected: a clean map");
assert.equal(mistakeAt(list, 1020, "me", null)?.id, "a", "nearest of the selected player");
assert.equal(mistakeAt(list, 1020, "me", "b")?.id, "b", "the picked one wins");
assert.equal(mistakeAt(list, 1020, null, "c")?.id, "c", "picked without a selected player");
assert.equal(mistakeAt(list, 1400, "me", "a"), null, "gone two seconds later");

console.log("replay stage: ok");
