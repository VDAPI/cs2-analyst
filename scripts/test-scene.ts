/**
 * Replay scene without a browser or a demo: labels that never touch and don't
 * flicker, the floor mask, the view cone, and the facts read from a round.
 *   npx tsx --tsconfig tsconfig.json scripts/test-scene.ts
 */
import assert from "node:assert/strict";
import { LabelLayout, crowded, ellipsize, leaderOf, lineHits, overlaps, type LabelItem, type Rect } from "@/lib/canvas/labels";
import { Springs, TimerLayout, spreadTokens, type Circle, type Point } from "@/lib/canvas/spread";
import { buildFloorMask, castCone } from "@/lib/canvas/floor-mask";
import { BombClock } from "@/lib/canvas/scene-events";
import type { Paint } from "@/lib/canvas/scene-shapes";
import { nickLimit } from "@/lib/canvas/scene-players";
import { drawTimers } from "@/lib/canvas/scene-utility";
import { blindLeft, bombAt, cloudTicks, roundFacts, shortWeapon } from "@/lib/canvas/scene-round";
import type { KillEvent, PlayerSnapshot, ReplayGrenadeEvent, RoundData } from "@/lib/replay/types";

let n = 0;
function test(name: string, run: () => void) {
  run();
  n++;
  console.log(`ok ${name}`);
}

const VIEW: Rect = { x: 0, y: 0, w: 900, h: 700 };
const R = 9;

/** Same numbers on every run. */
function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function item(id: number, x: number, y: number): LabelItem {
  return { id: `p${id}`, x, y, r: R, w: 62 + ((id * 17) % 60), h: 35 };
}

function touching(rects: Map<string, Rect>): string[] {
  const list = [...rects];
  return list.flatMap(([a, ra], i) => list.slice(i + 1).flatMap(([b, rb]) => (overlaps(ra, rb) ? [`${a}×${b}`] : [])));
}

function onTokens(rects: Map<string, Rect>, items: Circle[], slack = 0): number {
  let hits = 0;
  for (const r of rects.values()) for (const t of items) if (overlaps(r, { x: t.x - t.r, y: t.y - t.r, w: 2 * t.r, h: 2 * t.r }, slack)) hits++;
  return hits;
}

test("ten players in a heap: every label shown, none on another label or a token", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = random(seed);
    const points = Array.from({ length: 10 }, () => ({ x: 420 + rnd() * 60, y: 320 + rnd() * 60 }));
    spreadTokens(points, R, []);
    const items = points.map((p, i) => item(i, p.x, p.y));
    const spots = new LabelLayout().place({ items, blocks: [], soft: [], view: VIEW }, 0);
    assert.equal(spots.size, 10, `seed ${seed}: all labels fit`);
    assert.deepEqual(touching(spots), [], `seed ${seed}`);
    assert.equal(onTokens(spots, items), 0, `seed ${seed}: a label covers a token`);
  }
});

test("ten players on one point are pushed apart", () => {
  const points = Array.from({ length: 10 }, () => ({ x: 100, y: 100 }));
  spreadTokens(points, R, []);
  assert.ok(points.every((p, i) => points.every((q, j) => i === j || Math.hypot(p.x - q.x, p.y - q.y) > 1)));
  assert.ok(points.every((p) => Number.isFinite(p.x) && Math.hypot(p.x - 100, p.y - 100) < 60));
});

test("labels stay inside the view and away from the bomb", () => {
  const items = [item(0, 4, 4), item(1, 896, 4), item(2, 4, 696), item(3, 896, 696), item(4, 450, 350)];
  const bomb = { x: 450, y: 385, r: 24 };
  const spots = new LabelLayout().place({ items, blocks: [bomb], soft: [], view: VIEW }, 0);
  assert.equal(spots.size, 5);
  for (const r of spots.values()) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= VIEW.w && r.y + r.h <= VIEW.h);
  assert.equal(onTokens(spots, [bomb]), 0);
});

/** Busier than any real round (there a label moves about four times a minute): ten players walking between random points through a third of the map at running speed. */
function walk(seed: number, seconds: number, step: number): (t: number) => Point[] {
  const rnd = random(seed);
  const SPEED = 45; // px/s at a whole-map zoom
  const paths = Array.from({ length: 10 }, () => {
    const pts = [{ x: 280 + rnd() * 340, y: 210 + rnd() * 280 }];
    let to = { x: 280 + rnd() * 340, y: 210 + rnd() * 280 };
    for (let t = 0; t < seconds + 3; t += step) {
      const at = pts[pts.length - 1];
      const d = Math.hypot(to.x - at.x, to.y - at.y);
      if (d < 3) to = { x: 280 + rnd() * 340, y: 210 + rnd() * 280 };
      pts.push(d < 3 ? at : { x: at.x + ((to.x - at.x) / d) * SPEED * step, y: at.y + ((to.y - at.y) / d) * SPEED * step });
    }
    return pts;
  });
  return (t) => paths.map((p) => p[Math.min(p.length - 1, Math.round(t / step))]);
}

test("ten players walking for a minute: no overlap in any frame, no flicker", () => {
  const FPS = 30;
  const SECONDS = 60;
  for (const seed of [3, 11]) {
    const at = walk(seed, SECONDS, 1 / FPS);
    const layout = new LabelLayout();
    const last = new Map<string, Point>();
    const history = new Map<string, Point[]>();
    let jumps = 0;
    let bounces = 0;
    let hidden = 0;
    let frames = 0;
    for (let f = 0; f < SECONDS * FPS; f++) {
      const t = f / FPS;
      const items = at(t).map((p, i) => item(i, p.x, p.y));
      const future = () => [0.25, 0.5, 0.75, 1, 1.5, 2].map((s) => new Map(at(t + s).map((p, i) => [`p${i}`, p])));
      const spots = layout.place({ items, blocks: [], soft: [], view: VIEW, future }, f === 0 ? 0 : 1 / FPS);
      assert.deepEqual(touching(spots), [], `seed ${seed}, frame ${f}`);
      hidden += 10 - spots.size;
      frames++;
      for (const i of items) {
        const r = spots.get(i.id);
        if (!r) continue;
        const off = { x: r.x - i.x, y: r.y - i.y };
        const was = last.get(i.id);
        if (was && Math.hypot(off.x - was.x, off.y - was.y) > 45) jumps++;
        last.set(i.id, off);
        // Away and back within half a second = a flicker.
        const h = history.get(i.id) ?? [];
        h.push(off);
        if (h.length > FPS / 2) h.shift();
        const far = h.some((q) => Math.hypot(q.x - off.x, q.y - off.y) > 30);
        if (far && Math.hypot(h[0].x - off.x, h[0].y - off.y) < 3) {
          bounces++;
          h.length = 0;
        }
        history.set(i.id, h);
      }
    }
    const shown = frames * 10;
    console.log(`   seed ${seed}: ${layout.moves} moves, ${jumps} hops, ${bounces} bounces, ${hidden} hidden in ${shown} labels`);
    assert.ok(hidden / shown < 0.002, `hidden ${hidden}`);
    assert.ok(jumps / shown < 0.01, `hops ${jumps}`);
    assert.ok(bounces <= 1, `bounces ${bounces}`);
    assert.ok(layout.moves / (SECONDS * 10) < 0.7, `moves ${layout.moves}`);
  }
});

test("standing still: labels don't move at all", () => {
  const rnd = random(5);
  const items = Array.from({ length: 10 }, (_, i) => item(i, 300 + rnd() * 200, 300 + rnd() * 200));
  const layout = new LabelLayout();
  layout.place({ items, blocks: [], soft: [], view: VIEW }, 0);
  for (let i = 0; i < 90; i++) layout.place({ items, blocks: [], soft: [], view: VIEW }, 1 / 30);
  const a = layout.place({ items, blocks: [], soft: [], view: VIEW }, 1 / 30);
  for (let i = 0; i < 90; i++) assert.deepEqual([...layout.place({ items, blocks: [], soft: [], view: VIEW }, 1 / 60)], [...a]);
});

test("a label doesn't stand beside somebody else's body when there is room", () => {
  // Old bodies right beside the spots above and below the player.
  const items = [{ id: "a", x: 200, y: 200, r: 8, w: 60, h: 20 }];
  const bodies = [{ x: 161.5, y: 178, r: 6 }, { x: 161.5, y: 222, r: 6 }];
  const near = (others: Circle[]) => {
    const spot = new LabelLayout().place({ items, blocks: bodies, others, soft: [], view: { x: 0, y: 0, w: 400, h: 400 } }, 0).get("a");
    assert.ok(spot);
    const to = (p: Circle) => Math.hypot(p.x - Math.max(spot.x, Math.min(p.x, spot.x + 60)), p.y - Math.max(spot.y, Math.min(p.y, spot.y + 20))) - p.r;
    return bodies.some((c) => to(c) < to(items[0]) - 1);
  };
  assert.equal(near([]), true, "the case needs a body that gets in the way");
  assert.equal(near(bodies), false);
  // Boxed in, with old bodies wherever there is room: a living player keeps the nick, a dead one's is left out.
  const view = { x: 164, y: 158, w: 72, h: 42 };
  const boxed = (optional: boolean) =>
    new LabelLayout().place({ items: [{ ...items[0], w: 40, optional }], blocks: [], others: [{ x: 200, y: 165, r: 6 }], soft: [], view }, 0).size;
  assert.deepEqual([boxed(false), boxed(true)], [1, 0]);
});

test("nicks are shorter only on a small map", () => {
  assert.ok(nickLimit(true, 270) < nickLimit(true, 344) && nickLimit(true, 344) < nickLimit(false, 270));
});

test("after a jump the layout doesn't depend on what was before", () => {
  const items = Array.from({ length: 6 }, (_, i) => item(i, 300 + i * 25, 300 + (i % 2) * 20));
  const used = new LabelLayout();
  used.place({ items: items.map((i) => ({ ...i, x: i.x + 90 })), blocks: [], soft: [], view: VIEW }, 0);
  used.reset();
  const input = { items, blocks: [], soft: [], view: VIEW };
  assert.deepEqual([...used.place(input, 0)], [...new LabelLayout().place(input, 0)]);
});

test("a view too small for any label hides them instead of stacking", () => {
  const spots = new LabelLayout().place({ items: [item(0, 20, 20), item(1, 25, 25)], blocks: [], soft: [], view: { x: 0, y: 0, w: 40, h: 40 } }, 0);
  assert.equal(spots.size, 0);
  // Before the round loads there is nobody to label.
  assert.equal(new LabelLayout().place({ items: [], blocks: [], soft: [], view: VIEW }, 0).size, 0);
});

/** Labels run over by the line of another player. */
function lineOverLabel(rects: Map<string, Rect>, items: LabelItem[]): number {
  return items.reduce((n, i) => {
    const own = rects.get(i.id);
    const line = own && leaderOf(i, own);
    return n + (line ? [...rects].filter(([id, r]) => id !== i.id && lineHits(line, r)).length : 0);
  }, 0);
}

test("a line to a player: from the token's edge, none when the label is close", () => {
  const token = { x: 100, y: 100, r: 9 };
  assert.equal(leaderOf(token, { x: 80, y: 113, w: 40, h: 20 }), null);
  const line = leaderOf(token, { x: 160, y: 90, w: 40, h: 20 });
  assert.deepEqual(line, { x1: 109, y1: 100, x2: 172, y2: 100 });
  assert.ok(line && lineHits(line, { x: 120, y: 95, w: 10, h: 10 }));
  assert.ok(line && !lineHits(line, { x: 120, y: 101, w: 10, h: 10 }) && !lineHits(line, { x: 175, y: 95, w: 10, h: 10 }));
});

test("five players in a spawn corner: no line runs over somebody's nick", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = random(seed);
    // The view's edge leaves room on one side only, as at T spawn on Mirage.
    const points = Array.from({ length: 5 }, () => ({ x: 850 + rnd() * 35, y: 300 + rnd() * 35 }));
    spreadTokens(points, R, []);
    const items = points.map((p, i) => ({ ...item(i, p.x, p.y), h: 20 }));
    const spots = new LabelLayout().place({ items, blocks: [], soft: [], view: VIEW }, 0);
    assert.equal(spots.size, 5, `seed ${seed}`);
    assert.equal(lineOverLabel(spots, items), 0, `seed ${seed}`);
  }
});

test("a nick pushed onto a line comes back to its player soon after the way is free", () => {
  const layout = new LabelLayout();
  const me = { ...item(0, 450, 350), h: 20 };
  const far = (blocks: Circle[], dt = 1 / 30) => {
    const box = layout.place({ items: [me], blocks, soft: [], view: VIEW }, dt).get("p0");
    return !box || leaderOf(me, box) !== null;
  };
  assert.ok(far([{ x: 450, y: 350, r: 45 }], 0));
  let frames = 0;
  while (far([]) && frames < 300) frames++;
  assert.ok(frames > 10 && frames < 75, `back after ${frames / 30} s`);
});

test("smoke seconds: always on a plate, none over a player's number", () => {
  let texts = 0;
  let plates = 0;
  const ctx = new Proxy({}, { get: (_, key) => (key === "fillText" ? () => texts++ : key === "roundRect" ? () => plates++ : () => undefined), set: () => true });
  const paint = { ctx, small: true, tick: 0, pulse: true, fonts: { sans: "", mono: "" } } as unknown as Paint;
  const cloud = (r: number) => ({ id: "s", type: "SMOKE" as const, x: 100, y: 100, r, seconds: 12, left: 0.6, strength: 1, thrower: "a" });
  drawTimers(paint, [cloud(12)], [], new TimerLayout(), 0, VIEW);
  assert.deepEqual([texts, plates], [1, 1]);
  drawTimers(paint, [cloud(30)], [], new TimerLayout(), 0, VIEW);
  assert.deepEqual([texts, plates], [2, 2]);
  const crowd = Array.from({ length: 49 }, (_, i) => ({ x: 64 + (i % 7) * 12, y: 64 + Math.floor(i / 7) * 12, r: 8 }));
  drawTimers(paint, [cloud(12)], crowd, new TimerLayout(), 0, VIEW);
  assert.equal(texts, 2);
});

test("a shot that killed somebody stays clear of the nicks: the victim's, the killer's and a bystander's", () => {
  const shot = { x1: 450, y1: 350, x2: 450, y2: 100 };
  const layout = new LabelLayout();
  const killer = { ...item(0, 450, 350), h: 20 };
  const bystander = { ...item(1, 480, 220), h: 20 };
  const victim = { ...item(2, 450, 100), h: 20 };
  const items = [killer, bystander, victim];
  // Everybody's room below is taken, so without the shot the nicks above are on its way.
  const input = { items, blocks: [450, 480].map((x) => ({ x, y: 385, r: 20 })), soft: [], view: VIEW };
  const covering = (spots: Map<string, Rect>) => [...spots.values()].filter((b) => lineHits(shot, b)).length;
  assert.ok(covering(layout.place(input, 0)) > 0);
  let spots = new Map<string, Rect>();
  for (let f = 0; f < 30; f++) spots = layout.place({ ...input, lines: [shot] }, 1 / 60);
  assert.equal(spots.size, 3);
  assert.equal(covering(spots), 0);
});

test("a nick beside a crowd is joined to its player, alone it needs no line", () => {
  const me = item(0, 100, 100);
  const box = { x: 113, y: 90, w: 50, h: 20 };
  assert.deepEqual([...crowded([me, item(1, 125, 100), item(2, 300, 100)])], ["p0", "p1"]);
  assert.equal(leaderOf(me, box), null);
  assert.ok(leaderOf(me, box, true));
});

test("bomb: seconds inside the ring, beside it while somebody stands there", () => {
  const drawn: Point[] = [];
  const ctx = new Proxy({}, { get: (_, key) => (key === "fillText" ? (_text: string, x: number, y: number) => drawn.push({ x, y }) : () => undefined), set: () => true });
  const paint = { ctx, tick: 0, small: false, pulse: true, fonts: { sans: "", mono: "" } } as unknown as Paint;
  const bomb = { x: 100, y: 100, r: 17, seconds: 30, color: "#FFC23D" };
  const clock = new BombClock();
  assert.equal(clock.draw(paint, bomb, [], 0), null);
  assert.ok(Math.hypot(drawn[0].x - 100, drawn[0].y - 100) < 10);
  const defuser = { x: 103, y: 102, r: 9.5 };
  const body = { x: 100, y: 128, r: 8 };
  const box = clock.draw(paint, bomb, [defuser, body], 0);
  assert.ok(box);
  for (const t of [defuser, body]) assert.ok(Math.hypot(box.x - t.x, box.y - t.y) > t.r + 8);
  // Stays put while they shuffle about.
  const again = clock.draw(paint, bomb, [{ ...defuser, x: 97 }, body], 0);
  assert.deepEqual(again, box);
});

test("springs arrive without overshoot; dt 0 lands at once", () => {
  const s = new Springs();
  s.to("a", 0, 0, 0);
  let x = 0;
  for (let i = 0; i < 12; i++) {
    const next = s.to("a", 100, 0, 1 / 60).x;
    assert.ok(next >= x && next <= 100.01);
    x = next;
  }
  assert.ok(x > 90);
  assert.equal(s.to("a", 40, 0, 0).x, 40);
});

test("smoke seconds: in the middle, aside when somebody stands there", () => {
  const cloud = { x: 100, y: 100, r: 30 };
  assert.deepEqual(new TimerLayout().place("s", cloud, 20, 15, [], 0), { x: 100, y: 100 });
  const at = new TimerLayout().place("s", cloud, 20, 15, [{ x: 100, y: 100, r: 9 }], 0);
  assert.ok(Math.hypot(at.x - 100, at.y - 100) > 15);
});

test("long nicks end with an ellipsis, emoji stay whole", () => {
  const w = (s: string) => Array.from(s).length * 7;
  assert.equal(ellipsize("Dog", 50, w), "Dog");
  const cut = ellipsize("xX_TheLongestNickOnFaceit_Xx", 84, w);
  assert.ok(cut.endsWith("…") && w(cut) <= 84 && cut.startsWith("xX_The"));
  const emoji = ellipsize("🔥👨‍👩‍👧🔥👨‍👩‍👧🔥👨‍👩‍👧", 60, w);
  assert.ok(!/\u200d…$/.test(emoji) && !emoji.includes("\ufffd"));
  assert.equal(ellipsize("abc", 1, w), "…");
});

// ─── Floor and cone ───

const N = 128;
/** A room 20…108 with a wall down the middle (x 60–67), a 2 px drawn frame and a few specks outside. */
function room() {
  const px = new Uint8ClampedArray(N * N * 4);
  const set = (x: number, y: number, on: boolean) => (px[(y * N + x) * 4 + 3] = on ? 255 : 0);
  for (let y = 20; y < 108; y++) for (let x = 20; x < 108; x++) set(x, y, true);
  for (let y = 20; y < 80; y++) for (let x = 60; x < 68; x++) set(x, y, false);
  for (let x = 30; x < 50; x++) for (let y = 40; y < 42; y++) set(x, y, false);
  set(5, 5, true);
  set(6, 5, true);
  return buildFloorMask(px, N);
}

test("floor mask: specks dropped, walls kept, drawn lines don't block sight", () => {
  const m = room();
  const at = (x: number, y: number) => y * N + x;
  assert.equal(m.floor[at(5, 5)], 0);
  assert.equal(m.floor[at(30, 30)], 1);
  assert.equal(m.floor[at(40, 40)], 0);
  assert.equal(m.sight[at(40, 40)], 1);
  assert.equal(m.sight[at(63, 50)], 0);
});

test("cone stops at walls and smokes; none from inside a smoke", () => {
  const m = room();
  const reach = (pts: Float32Array | null) => {
    assert.ok(pts);
    const i = Math.floor(pts.length / 4) * 2;
    return Math.hypot(pts[i] - 30, pts[i + 1] - 60);
  };
  const wall = reach(castCone(m, 30, 60, 0, 100, []));
  assert.ok(wall > 27 && wall < 31, `wall at ${wall}`);
  const smoke = reach(castCone(m, 30, 60, 0, 100, [{ x: 50, y: 60, r: 6 }]));
  assert.ok(Math.abs(smoke - 14) < 1.5, `smoke at ${smoke}`);
  assert.equal(castCone(m, 50, 60, 0, 100, [{ x: 50, y: 60, r: 6 }]), null);
  assert.ok(Math.abs(reach(castCone(null, 30, 60, 0, 100, [])) - 100) < 0.01);
  // Up the drawn frame: sight goes over it.
  const up = castCone(m, 40, 70, -Math.PI / 2, 45, []);
  assert.ok(up);
  assert.ok(Math.min(...Array.from(up).filter((_, i) => i % 2 === 1)) < 27);
});

// ─── Round facts ───

const player = (steamId: string, blind?: number): PlayerSnapshot => ({
  steamId, name: steamId, team: steamId === "t" ? "T" : "CT", x: 0, y: 0, z: 0, yaw: 0, health: 100, isAlive: true, weapon: "AK-47", ...(blind ? { blind } : {}),
});
const kill = (tick: number, victimSteamId: string): KillEvent => ({
  tick, attackerSteamId: "t", attackerName: "t", attackerX: 0, attackerY: 0, attackerZ: 0, victimSteamId, victimName: victimSteamId, victimX: 0, victimY: 0, victimZ: 0, weapon: "ak47", headshot: false,
});
const round = (o: Partial<RoundData>): RoundData => ({ frames: [], kills: [], grenadeEvents: [], bombEvents: [], startTick: 0, endTick: 1000, ...o });

test("round facts: one death per victim, sides, flashes that run out", () => {
  const frames = [0, 8, 16, 24, 32].map((tick) => ({ tick, players: [player("t"), player("ct", tick >= 8 && tick < 24 ? 2 : undefined)] }));
  const f = roundFacts(round({ frames, kills: [kill(50, "ct"), kill(20, "ct"), kill(30, "x")] }));
  assert.deepEqual(f.deaths.map((k) => [k.victimSteamId, k.tick]), [["ct", 20], ["x", 30]]);
  assert.equal(f.sideOf.get("t"), "T");
  assert.equal(blindLeft(f, "ct", 0), 0);
  assert.equal(blindLeft(f, "ct", 8), 1);
  assert.ok(Math.abs(blindLeft(f, "ct", 20) - (1 - 12 / 128)) < 1e-9);
  assert.equal(blindLeft(f, "ct", 24), 0);
  assert.equal(blindLeft(f, "t", 10), 0);
  assert.deepEqual(roundFacts(round({})).deaths, []);
});

test("bomb, clouds and weapon names", () => {
  const b = (tick: number, type: "PLANTED" | "DEFUSED" | "EXPLODED") => ({ tick, type, x: 0, y: 0, z: 0, site: "A" });
  assert.equal(bombAt([], 10), null);
  assert.equal(bombAt([b(20, "PLANTED")], 10), null);
  assert.equal(bombAt([b(20, "PLANTED"), b(90, "DEFUSED")], 50)?.end, null);
  assert.equal(bombAt([b(20, "PLANTED"), b(90, "DEFUSED")], 90)?.end?.type, "DEFUSED");
  const g = (type: ReplayGrenadeEvent["type"], duration: number | null) => ({ type, duration }) as ReplayGrenadeEvent;
  assert.equal(cloudTicks(g("SMOKE", null)), 18 * 64);
  assert.equal(cloudTicks(g("INCENDIARY", 5500)), 5.5 * 64);
  assert.equal(cloudTicks(g("FLASH", 3000)), 0);
  assert.equal(shortWeapon("M9 Bayonet", "nóż"), "nóż");
  assert.equal(shortWeapon("Desert Eagle", "nóż"), "Deagle");
  assert.equal(shortWeapon("AK-47", "nóż"), "AK-47");
});

console.log(`\n${n} scene tests passed`);
