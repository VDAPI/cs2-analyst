/**
 * The made-up match behind the live example on the homepage. Nothing here comes
 * from a real demo. Positions are pixels of the 1024 × 1024 Mirage radar and
 * stay on its walkable part; distances on the map are measured, not typed in.
 */
import type { MomentCallout, MomentMark, MomentPlayer } from "@/components/studio";
import { radarCrop, type RadarCrop } from "@/lib/studio/radar-crop";
import { getMapConfig } from "@/lib/utils/maps";
import type { MessageKey } from "@/lib/i18n/translate";
import type { AxisRound, BuyType, InsightTone, Side } from "@/lib/studio/rounds";

export const SAMPLE_MAP = "de_mirage";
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
  /** The part of the map to show; the whole map when left out. */
  crop?: RadarCrop;
}

export const SAMPLE_CALLOUTS: MomentCallout[] = [
  { text: "A", x: 548, y: 822 },
  { text: "B", x: 177, y: 250 },
  { text: "Palace", x: 812, y: 838 },
  { text: "Ramp", x: 672, y: 690 },
  { text: "Mid", x: 620, y: 465 },
];

/** Close-ups have the proportions of the whole map, so the frame doesn't jump between rounds. */
const A_CROP = closeUp(SAMPLE_MAP, 415, 556, 540);
/** Lower, so the death in Palace is visible on the first screen without scrolling. */
const PALACE_CROP = closeUp(SAMPLE_MAP, 415, 600, 540);

function closeUp(map: string, x: number, y: number, w: number): RadarCrop {
  const whole = radarCrop(map);
  return { x, y, w, h: (w * whole.h) / whole.w };
}

type Point = [number, number];

/** The map config knows units per pixel; a unit is 1.905 cm. */
const METRES_PER_PX = ((getMapConfig(SAMPLE_MAP)?.scale ?? 5) * 1.905) / 100;
const metres = (a: Point, b: Point) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * METRES_PER_PX);
/** "Close enough to trade" on the palace moments. */
const TRADE_METRES = 13;

const ct = (x: number, y: number, name?: string, extra?: Partial<MomentPlayer>): MomentPlayer => ({ x, y, side: "CT", name, ...extra });
const t = (x: number, y: number, name?: string, extra?: Partial<MomentPlayer>): MomentPlayer => ({ x, y, side: "T", name, ...extra });

/** A player who died too far from the next teammate to be traded. */
function untraded(
  time: string,
  victim: { name: string; at: Point },
  mate: { name: string; at: Point },
  killer: { name: string; at: Point },
  others: MomentPlayer[],
  crop = PALACE_CROP
): SampleMoment {
  const m = metres(mate.at, victim.at);
  return {
    time,
    crop,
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
export const BOMB_ON_A: MomentMark = { kind: "label", at: [548, 822], text: "C4" };

/** One frozen moment per round an insight points at; every other round has none. */
export const SAMPLE_MOMENTS: Record<number, SampleMoment> = {
  14: untraded("1:08", { name: "vex", at: [698, 842] }, { name: "kuba", at: [880, 690] }, { name: "nox", at: [600, 705] }, [
    t(738, 680, "olo"),
    t(720, 420, "miki"),
    t(735, 250, "zed"),
    ct(500, 630),
    ct(440, 862),
    ct(420, 440, undefined, { state: "unseen" }),
    ct(250, 320, undefined, { state: "unseen" }),
  ]),
  17: untraded("0:43", { name: "kuba", at: [690, 842] }, { name: "vex", at: [878, 700] }, { name: "nox", at: [545, 700] }, [
    t(640, 420, "olo"),
    t(725, 380, "miki"),
    t(590, 210, "zed"),
    ct(440, 862),
    ct(500, 630),
    ct(420, 440, undefined, { state: "unseen" }),
    ct(250, 320, undefined, { state: "unseen" }),
  ]),
  22: untraded("0:31", { name: "kuba", at: [690, 842] }, { name: "olo", at: [812, 600] }, { name: "rex", at: [505, 655] }, [
    t(500, 530, "miki"),
    ct(440, 862),
    ct(285, 740, undefined, { state: "unseen" }),
    ct(250, 320, undefined, { state: "unseen" }),
  ], A_CROP),
  4: {
    time: "1:02",
    label: { key: "landing.sample.rotationMoment", params: { name: "olo", n: 3 } },
    players: [
      ct(275, 580, "olo"),
      ct(330, 265, "miki"),
      ct(500, 630, "zed"),
      ct(440, 862, "vex"),
      ct(738, 680, "kuba"),
      t(812, 600),
      t(720, 420),
      t(580, 130, undefined, { state: "unseen" }),
      t(500, 175, undefined, { state: "unseen" }),
      t(395, 180, undefined, { state: "unseen" }),
    ],
    marks: [{ kind: "route", tone: "warning", points: [[177, 335], [110, 352], [110, 440], [280, 448], [280, 560]] }],
  },
  10: {
    time: "0:51",
    label: { key: "landing.sample.rotationMoment", params: { name: "miki", n: 4 } },
    players: [
      ct(500, 625, "miki"),
      ct(110, 320, "olo"),
      ct(495, 720, "zed"),
      ct(440, 862, "vex"),
      ct(738, 680, "kuba"),
      t(812, 600),
      t(600, 130, undefined, { state: "unseen" }),
      t(540, 180, undefined, { state: "unseen" }),
      t(455, 180, undefined, { state: "unseen" }),
      t(350, 135, undefined, { state: "unseen" }),
    ],
    marks: [{ kind: "route", tone: "warning", points: [[330, 265], [445, 265], [462, 370], [500, 410], [500, 605]] }],
  },
  3: {
    time: "0:24",
    label: { key: "landing.sample.retakeMoment", params: { us: 4, them: 2 } },
    crop: A_CROP,
    players: [
      ct(485, 720, "vex"),
      ct(440, 862, "olo"),
      ct(525, 650, "miki"),
      ct(500, 590, "zed"),
      t(690, 842),
      t(738, 680),
      t(625, 735, undefined, { state: "dead" }),
    ],
    marks: [
      { kind: "shot", tone: "good", from: [525, 650], to: [625, 735] },
      BOMB_ON_A,
    ],
  },
  6: {
    time: "0:09",
    label: { key: "landing.sample.retakeMoment", params: { us: 2, them: 3 } },
    players: [
      ct(400, 855, "vex", { nameLeft: true }),
      ct(285, 740, "olo"),
      ct(505, 640, "zed", { state: "dead" }),
      t(590, 725),
      t(690, 842),
      t(738, 680),
    ],
    marks: [{ kind: "shot", from: [590, 725], to: [505, 640] }, BOMB_ON_A],
  },
  9: {
    time: "0:21",
    label: { key: "landing.sample.retakeMoment", params: { us: 5, them: 2 } },
    crop: A_CROP,
    players: [
      ct(440, 862, "vex"),
      ct(485, 720, "olo"),
      ct(525, 650, "miki"),
      ct(735, 690, "kuba", { nameLeft: true }),
      ct(500, 590, "zed"),
      t(690, 842),
      t(612, 850),
      t(600, 735, undefined, { state: "dead" }),
    ],
    marks: [
      { kind: "shot", tone: "good", from: [485, 720], to: [600, 735] },
      { kind: "route", tone: "good", points: [[850, 565], [812, 600], [812, 695], [754, 692]] },
      BOMB_ON_A,
    ],
  },
};

/** Players of one side still alive on a moment. */
export function aliveOn(moment: SampleMoment, side: Side): number {
  return moment.players.filter((p) => p.side === side && p.state !== "dead").length;
}
