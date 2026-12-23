/**
 * The made-up match behind the live example on the homepage. Nothing here comes
 * from a real demo. Positions are pixels of the 1024 × 1024 Mirage radar and
 * stay on its walkable part; distances on the map are measured, not typed in.
 */
import type { MomentCallout, MomentMark, MomentPlayer } from "@/components/studio";
import type { MessageKey } from "@/lib/i18n/translate";
import type { AxisRound, BuyType, InsightTone, Side } from "@/lib/studio/rounds";

export const SAMPLE_MAP = "de_mirage";
export const SAMPLE_DATE = "18.12.2026";
export const SAMPLE_SCORE = { us: 13, them: 11 };
/** Round the example opens on: the one that explains itself fastest. */
export const SAMPLE_START_ROUND = 17;

/** Side, won (1) or lost (0), buy type. */
const ROUND_CODES =
  "CT1P CT1S CT1F CT0F CT1F CT0F CT0S CT0E CT1F CT0F CT1F CT1F T0P T0E T1F T1F T0F T0F T0E T1F T1F T0F T1F T1F";

export const SAMPLE_ROUNDS: AxisRound[] = ROUND_CODES.split(" ").map((code, i) => {
  const [, side, won, buy] = /^(CT|T)([01])([PESF])$/.exec(code)!;
  return { nr: i + 1, side: side as Side, won: won === "1", buy: buy as BuyType };
});

export interface SampleInsight {
  nr: number;
  tone: InsightTone;
  side: Side;
  title: MessageKey;
  advice: MessageKey;
  value: string;
  /** Pro value next to ours. */
  pro: string;
  /** Names with counts, or a translated phrase. */
  who: string | { key: MessageKey };
  rounds: number[];
}

export const SAMPLE_INSIGHTS: SampleInsight[] = [
  {
    nr: 1,
    tone: "mistake",
    side: "T",
    title: "landing.sample.palaceTitle",
    advice: "landing.sample.palaceAdvice",
    value: "3",
    pro: "1",
    who: "kuba 2 · vex 1",
    rounds: [14, 17, 22],
  },
  {
    nr: 2,
    tone: "warning",
    side: "CT",
    title: "landing.sample.rotationTitle",
    advice: "landing.sample.rotationAdvice",
    value: "2",
    pro: "1",
    who: "olo 1 · miki 1",
    rounds: [4, 10],
  },
  {
    nr: 3,
    tone: "good",
    side: "CT",
    title: "landing.sample.retakeTitle",
    advice: "landing.sample.retakeAdvice",
    value: "2/3",
    pro: "2/5",
    who: { key: "landing.sample.wholeTeam" },
    rounds: [3, 6, 9],
  },
];

export interface SampleMoment {
  /** Round clock, or the bomb timer once it is planted. */
  time: string;
  label: { key: MessageKey; params?: Record<string, string | number> };
  players: MomentPlayer[];
  marks: MomentMark[];
}

export const SAMPLE_CALLOUTS: MomentCallout[] = [
  { text: "A", x: 540, y: 780 },
  { text: "B", x: 235, y: 290 },
  { text: "Palace", x: 800, y: 803 },
  { text: "Ramp", x: 690, y: 602 },
  { text: "Mid", x: 640, y: 425 },
];

type Point = [number, number];

/** Mirage's radar is 5 units per pixel, a unit is 1.905 cm. */
const METRES_PER_PX = (5 * 1.905) / 100;
const metres = (a: Point, b: Point) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * METRES_PER_PX);
/** "Close enough to trade" on the palace moments. */
const TRADE_METRES = 10;

const ct = (x: number, y: number, name?: string, extra?: Partial<MomentPlayer>): MomentPlayer => ({ x, y, side: "CT", name, ...extra });
const t = (x: number, y: number, name?: string, extra?: Partial<MomentPlayer>): MomentPlayer => ({ x, y, side: "T", name, ...extra });

/** A player who died too far from the next teammate to be traded. */
function untraded(
  time: string,
  victim: { name: string; at: Point },
  mate: { name: string; at: Point },
  killer: { name: string; at: Point },
  others: MomentPlayer[]
): SampleMoment {
  const m = metres(mate.at, victim.at);
  return {
    time,
    label: { key: "landing.sample.palaceMoment", params: { name: victim.name, mate: mate.name, m } },
    players: [
      ...others,
      t(...mate.at, mate.name),
      ct(...killer.at, killer.name, { state: "killer", nameLeft: true }),
      t(...victim.at, victim.name, { state: "dead" }),
    ],
    marks: [
      { kind: "zone", at: victim.at, radius: TRADE_METRES / METRES_PER_PX, label: `${TRADE_METRES} m` },
      { kind: "distance", from: mate.at, to: victim.at, label: `${m} m` },
      { kind: "shot", from: killer.at, to: victim.at },
    ],
  };
}

/** Stands in for the "A" callout, which would sit under it. */
export const BOMB_ON_A: MomentMark = { kind: "label", at: [548, 780], text: "C4" };

/** One frozen moment per round an insight points at; every other round has none. */
export const SAMPLE_MOMENTS: Record<number, SampleMoment> = {
  14: untraded(
    "1:08",
    { name: "vex", at: [664, 798] },
    { name: "kuba", at: [845, 690] },
    { name: "nox", at: [600, 725] },
    [
      t(735, 655, "olo"),
      t(715, 420, "miki"),
      t(700, 330, "zed"),
      ct(515, 560),
      ct(440, 808),
      ct(440, 470, undefined, { state: "unseen" }),
      ct(300, 360, undefined, { state: "unseen" }),
    ]
  ),
  17: untraded(
    "0:43",
    { name: "kuba", at: [662, 800] },
    { name: "vex", at: [845, 656] },
    { name: "nox", at: [530, 645] },
    [
      t(620, 470, "olo"),
      t(710, 415, "miki"),
      t(590, 235, "zed"),
      ct(440, 805),
      ct(510, 565),
      ct(445, 470, undefined, { state: "unseen" }),
      ct(290, 350, undefined, { state: "unseen" }),
    ]
  ),
  22: untraded(
    "0:31",
    { name: "kuba", at: [662, 797] },
    { name: "olo", at: [775, 600] },
    { name: "rex", at: [495, 610] },
    [
      t(515, 470, "miki"),
      ct(455, 800),
      ct(330, 700, undefined, { state: "unseen" }),
      ct(225, 350, undefined, { state: "unseen" }),
    ]
  ),
  4: {
    time: "1:02",
    label: { key: "landing.sample.rotationMoment", params: { name: "olo", n: 3 } },
    players: [
      ct(325, 560, "olo"),
      ct(300, 300, "miki"),
      ct(515, 570, "zed"),
      ct(440, 805, "vex"),
      ct(620, 730, "kuba"),
      t(735, 655),
      t(700, 420),
      t(400, 190, undefined, { state: "unseen" }),
      t(330, 187, undefined, { state: "unseen" }),
      t(560, 240, undefined, { state: "unseen" }),
    ],
    marks: [
      { kind: "route", tone: "warning", points: [[215, 362], [179, 388], [179, 452], [312, 466], [325, 545]] },
    ],
  },
  10: {
    time: "0:51",
    label: { key: "landing.sample.rotationMoment", params: { name: "miki", n: 4 } },
    players: [
      ct(515, 575, "miki"),
      ct(180, 290, "olo", { nameLeft: true }),
      ct(505, 660, "zed", { nameLeft: true }),
      ct(440, 805, "vex"),
      ct(650, 660, "kuba"),
      t(790, 600),
      t(425, 230, undefined, { state: "unseen" }),
      t(370, 190, undefined, { state: "unseen" }),
      t(300, 187, undefined, { state: "unseen" }),
      t(500, 255, undefined, { state: "unseen" }),
    ],
    marks: [
      { kind: "route", tone: "warning", points: [[320, 300], [440, 305], [478, 340], [492, 425], [515, 500], [515, 558]] },
    ],
  },
  3: {
    time: "0:24",
    label: { key: "landing.sample.retakeMoment", params: { us: 4, them: 2 } },
    players: [
      ct(500, 690, "vex", { nameLeft: true }),
      ct(425, 812, "olo"),
      ct(535, 640, "miki"),
      ct(515, 560, "zed", { nameLeft: true }),
      t(675, 806),
      t(700, 655),
      t(620, 730, undefined, { state: "dead" }),
    ],
    marks: [
      { kind: "shot", tone: "good", from: [535, 640], to: [620, 730] },
      { kind: "route", tone: "good", points: [[330, 740], [345, 805], [409, 811]] },
      BOMB_ON_A,
    ],
  },
  6: {
    time: "0:09",
    label: { key: "landing.sample.retakeMoment", params: { us: 2, them: 3 } },
    players: [
      ct(395, 820, "vex", { nameLeft: true }),
      ct(320, 700, "olo"),
      ct(505, 640, "zed", { state: "dead" }),
      t(585, 725),
      t(675, 806),
      t(715, 650),
    ],
    marks: [
      { kind: "shot", from: [585, 725], to: [505, 640] },
      BOMB_ON_A,
    ],
  },
  9: {
    time: "0:21",
    label: { key: "landing.sample.retakeMoment", params: { us: 5, them: 2 } },
    players: [
      ct(455, 805, "vex", { nameLeft: true }),
      ct(500, 690, "olo", { nameLeft: true }),
      ct(535, 640, "miki", { nameLeft: true }),
      ct(735, 655, "kuba", { nameLeft: true }),
      ct(515, 565, "zed", { nameLeft: true }),
      t(665, 800),
      t(610, 815),
      t(585, 700, undefined, { state: "dead" }),
    ],
    marks: [
      { kind: "shot", tone: "good", from: [500, 690], to: [585, 700] },
      { kind: "route", tone: "good", points: [[785, 560], [775, 640], [747, 654]] },
      BOMB_ON_A,
    ],
  },
};

/** Players of one side still alive on a moment. */
export function aliveOn(moment: SampleMoment, side: Side): number {
  return moment.players.filter((p) => p.side === side && p.state !== "dead").length;
}
