/**
 * Regression test for the shared "studio" UI (style A, docs/zespol/styl/STYL.md).
 * Run: npm run test:studio
 *
 * 1. Panel cookie: round trip, junk dropped, size bounded.
 * 2. togglePanel() never leaves a screen with every panel shut.
 * 3. splitHalves(): two halves of 12, one row per overtime, short matches.
 * 4. Round / insight selection always agrees with itself.
 *
 * No database, demo file or network needed.
 */
import { pageSlice } from "@/components/ui/pager";
import { parsePanels, serializePanels, togglePanel } from "@/lib/studio/panels";
import { insightsOfRound, selectInsight, selectRound, splitHalves, type AxisRound, type Insight } from "@/lib/studio/rounds";
import { radarCrop } from "@/lib/studio/radar-crop";
import { MAP_CONFIGS } from "@/lib/utils/maps";
import { replayHref } from "@/components/studio/replay-link";

const checks: [string, boolean][] = [];
const check = (label: string, ok: boolean) => checks.push([label, ok]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ─── 1. Cookie ─────────────────────────────────────────
const five = [1, 2, 3, 4, 5];
check("paging: the last page is short", same(pageSlice(five, 3, 2), { items: [5], page: 3, pages: 3 }));
check("paging: past the end = last page", pageSlice(five, 9, 2).page === 3);
check("paging: junk, zero and repeated values = first page", [undefined, "", "x", "0", "-2", ["2", "3"]].every((p) => pageSlice(five, Number(p), 2).page === 1));
check("paging: nothing to show", same(pageSlice([], 2, 2), { items: [], page: 1, pages: 1 }));
check("cookie round trip", same(parsePanels(serializePanels(["report.rounds", "team.insights"])), ["report.rounds", "team.insights"]));
check("no cookie = everything open", same(parsePanels(undefined), []));
check("junk ids are dropped", same(parsePanels("a.b~<script>~~A B~x;y~c"), ["a.b", "c"]));
check("duplicates are dropped", same(parsePanels("a.b~a.b"), ["a.b"]));
check("cookie stays small", serializePanels(Array.from({ length: 500 }, (_, i) => `screen.${i}`)).length < 3500);
check("newest entries survive the cap", parsePanels(serializePanels(Array.from({ length: 500 }, (_, i) => `s.${i}`))).includes("s.499"));

// ─── 2. Toggling ───────────────────────────────────────
const cols = [["r.a", "r.b"], ["r.p"]];
check("shuts and opens", same(togglePanel(togglePanel([], "r.a", cols), "r.a", cols), []));
check("shutting the last left panel opens the right column", same(togglePanel(["r.p", "r.a"], "r.b", cols), ["r.a", "r.b"]));
check("shutting the preview last opens the first left panel", same(togglePanel(["r.a", "r.b"], "r.p", cols), ["r.b", "r.p"]));
check("a lone column keeps its last panel", same(togglePanel(["x.a"], "x.b", [["x.a", "x.b"]]), ["x.a"]));
check("a panel outside columns may be shut alone", same(togglePanel([], "y.a"), ["y.a"]));
check("other screens don't count", same(togglePanel(["z.q"], "r.a", cols), ["z.q", "r.a"]));

// ─── 3. Halves ─────────────────────────────────────────
const match = (n: number): AxisRound[] =>
  Array.from({ length: n }, (_, i) => ({ nr: i + 1, side: i < 12 ? "CT" : "T", won: i % 2 === 0 }));
check("24 rounds = two halves", same(splitHalves(match(24)).map((h) => [h.side, h.won, h.lost]), [["CT", 6, 6], ["T", 6, 6]]));
check("a match decided before halftime = one row", splitHalves(match(9)).length === 1);
check("overtime rows of 6", same(splitHalves(match(34)).map((h) => [h.key, h.side, h.rounds.length]), [["1", "CT", 12], ["2", "T", 12], ["ot1", null, 6], ["ot2", null, 4]]));
check("order doesn't matter", same(splitHalves(match(24).reverse()), splitHalves(match(24))));

// ─── 4. Selection ──────────────────────────────────────
const insight = (nr: number, rounds: number[]): Insight => ({ nr, tone: "mistake", title: `#${nr}`, value: "1", rounds });
const insights = [insight(1, [14, 17]), insight(2, [4, 6]), insight(3, [6, 9])];
check("no open insight stays closed", same(selectRound(insights, { round: 1, insight: null }, 14), { round: 14, insight: null }));
check("keeps an insight that covers the round", same(selectRound(insights, { round: 4, insight: 3 }, 6), { round: 6, insight: 3 }));
check("switches to one that covers it", same(selectRound(insights, { round: 4, insight: 2 }, 17), { round: 17, insight: 1 }));
check("closes when no insight covers it", same(selectRound(insights, { round: 4, insight: 2 }, 20), { round: 20, insight: null }));
check("a round number inside a row opens that insight", same(selectRound(insights, { round: 4, insight: null }, 6, 3), { round: 6, insight: 3 }));
check("opening an insight jumps to its first round", same(selectInsight(insights, { round: 17, insight: 1 }, 2), { round: 4, insight: 2 }));
check("opening keeps the round when it fits", same(selectInsight(insights, { round: 6, insight: 2 }, 3), { round: 6, insight: 3 }));
check("closing keeps the round", same(selectInsight(insights, { round: 6, insight: 2 }, null), { round: 6, insight: null }));
check("two insights on one round", insightsOfRound(insights, 6).length === 2);

// ─── 5. Map crops and replay link ──────────────────────
for (const name of Object.keys(MAP_CONFIGS)) {
  const c = radarCrop(name);
  check(`${name}: crop lies inside the radar`, c.x >= 0 && c.y >= 0 && c.w > 0 && c.h > 0 && c.x + c.w <= 1024 && c.y + c.h <= 1024);
}
check("replay link opens the same moment", replayHref({ matchId: "m1", round: 17, tick: 120 }) === "/replay/m1?round=17&tick=120");
check("tick 0 is a moment too", replayHref({ matchId: "m1", round: 1, tick: 0 }) === "/replay/m1?round=1&tick=0");

let failed = 0;
for (const [label, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? "✓" : "✗"} ${label}`);
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
