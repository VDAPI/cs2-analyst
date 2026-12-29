import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { roundClock } from "@/lib/team/breakdown-text";
import { EARLY_ENTRY_S, type Habit } from "@/lib/team/habits";
import { median, USUAL_FROM } from "@/lib/team/prep";
import { SIDE_VAR } from "@/components/studio/tones";

/** One habit in words, shared by the screen and the printed page. */
export interface HabitView {
  value: string;
  unit: string;
  title: string;
  facts: string[];
  /** "z 2 map" when it is counted over more than the open one. */
  scope: string | null;
  /** What we do about it; only when their own rounds back it. */
  answer: string | null;
  /** Our side the line belongs to in the plan. */
  ours: "CT" | "T";
}

const UNIT: Record<Habit["kind"], MessageKey> = {
  aim: "teamRival.unit.fullT",
  tempo: "teamRival.unit.entries",
  awp: "teamRival.unit.fullCt",
  window: "teamRival.unit.fullCt",
  sign: "teamRival.unit.times",
  opening: "teamRival.unit.duels",
  thin: "teamRival.unit.fullCt",
  fake: "teamRival.unit.times",
  pick: "teamRival.unit.duels",
  push: "teamRival.unit.roundsCt",
  buy: "teamRival.unit.times",
  pistols: "teamRival.unit.pistols",
};
const AWP_UNIT = { who: "teamRival.unit.fullCt", attack: "teamRival.unit.fullT", none: "teamRival.unit.full" } as const;

const SIGN = { nukeSecret: "signNukeSecret", infernoB: "signInfernoB", infernoBNow: "signInfernoBNow" } as const;

function words(t: TFunction, names: Record<string, string>, h: Habit): { title: string; facts: string[]; answer: string | null } {
  switch (h.kind) {
    case "aim": {
      const other = h.site === "A" ? "B" : "A";
      const wrong = h.flop != null || h.won.n * 2 <= h.won.of && h.other != null && h.other.n >= 2 && h.other.won * 2 > h.other.n;
      const { flop } = h;
      return {
        title: wrong ? t("teamRival.habit.aimWrong", { site: h.site, other }) : h.lanes.length > 0 ? t("teamRival.habit.aimVia", { site: h.site, lanes: h.lanes.join(" + ") }) : t("teamRival.habit.aim", { site: h.site }),
        facts: flop ? [t("teamRival.flop", { site: h.site, other, ...flop.here, m: flop.there.n, ofM: flop.there.of })] : [
          t(h.wonFull ? "teamRival.wonFull" : "teamRival.won", { ...h.won }),
          // Why three: said instead of the other site, which has its own line in the full-buy cell.
          ...(h.held
            ? [t("teamRival.held", { site: h.site, n: h.held.three.n, of: h.held.three.of, m: h.held.fewer.n, ofM: h.held.fewer.of })]
            : h.other
              ? [t("teamRival.second", { name: t("teamRival.siteOther", { site: other }), ...h.other })]
              : []),
        ],
        answer: h.answer && t(`teamRival.answer.${h.answer.key}`, { site: h.answer.site, other: h.site }),
      };
    }
    case "tempo": {
      const early = roundClock(EARLY_ENTRY_S);
      const usual = roundClock(median(h.times));
      const first = t("teamRival.earliest", { clock: roundClock(h.times[0]) });
      return {
        title: h.pace === "slow" ? t("teamRival.habit.slow", { clock: usual }) : h.pace === "fast" ? t("teamRival.habit.fast", { clock: early }) : t("teamRival.habit.tempo", { clock: early }),
        facts: h.pace === "slow" ? [h.n === h.of ? t("teamRival.neverBefore", { clock: early }) : t("teamRival.lateIn", { clock: early, n: h.n, of: h.of }), first, t("teamRival.noPistols")] : [first, ...(h.of >= USUAL_FROM ? [t("teamRival.usually", { clock: usual })] : [])],
        answer: h.answer && t("teamRival.answer.noEarlyRotation", { clock: early }),
      };
    }
    case "awp": {
      const who = names[h.steamId ?? ""] ?? "";
      const attack = h.attack.of > 0 ? [t("teamRival.awpAttack", { ...h.attack })] : [];
      return {
        title: h.mode === "who" ? t("teamRival.habit.awp", { name: who }) : t(h.mode === "attack" ? "teamRival.habit.noAwpAttack" : "teamRival.habit.noAwp"),
        facts: h.mode === "who" ? [...(h.spot ? [t("teamRival.awpSpot", { ...h.spot })] : []), ...attack] : [],
        answer: null,
      };
    }
    case "window": {
      const gone = roundClock(h.clearS);
      return {
        title: h.mode === "open" ? t("teamRival.habit.window", { place: h.place, clock: gone }) : t("teamRival.habit.windowHeld", { place: h.alone?.spot ?? h.place }),
        facts:
          h.mode === "open"
            ? [t("teamRival.clearAfter", { n: h.fire.of - h.fire.n, of: h.fire.of }), ...(h.alone ? [t("teamRival.alone", { ...h.alone })] : [])]
            : [t("teamRival.goneAt", { clock: gone }), t("teamRival.rushIn", { n: h.fell.in, m: h.fell.out })],
        answer: h.answer && (h.answer.key === "goAfter" ? t("teamRival.answer.goAfter", { place: h.answer.place, clock: roundClock(h.answer.s) }) : t("teamRival.answer.together", { place: h.answer.place })),
      };
    }
    case "sign":
      return {
        title: t(`teamRival.habit.${SIGN[h.sign]}`, { n: h.points.length }),
        facts: [
          ...(h.sign === "nukeSecret" ? [t("teamRival.by", { clock: "1:40" })] : []),
          ...(h.sign === "infernoB" && h.before.n < h.before.of ? [t("teamRival.before", { ...h.before })] : [t("teamRival.without", { ...h.without })]),
          ...(h.sign === "nukeSecret" && h.then.A + h.then.B > 0 ? [t("teamRival.then", { a: h.then.A, b: h.then.B })] : []),
        ],
        answer: h.answer && t(`teamRival.answer.${SIGN[h.answer.key]}`),
      };
    case "opening": {
      const by = roundClock(h.beforeS);
      return {
        title: t("teamRival.habit.opening", { place: h.place, clock: by }),
        facts: [
          t("teamRival.laterDuels", { ...h.later }),
          ...(h.from ? [t("teamRival.shotFrom", { name: names[h.from.steamId ?? ""] ?? "", place: h.from.place, n: h.from.n }).trim()] : []),
        ],
        answer: h.answer && t(h.from ? "teamRival.answer.stayBackFrom" : "teamRival.answer.stayBack", { place: h.place, clock: by, from: h.from?.place ?? "" }),
      };
    }
    case "thin":
      return {
        title: t("teamRival.habit.thin", { site: h.site }),
        facts: [t("teamRival.thinWon", { ...h.won, m: h.more.n, ofM: h.more.of }), t("teamRival.awpAway", { name: names[h.awpAway.steamId] ?? "", site: h.site, n: h.awpAway.n, of: h.awpAway.of })],
        answer: t("teamRival.answer.goThere", { site: h.site }),
      };
    case "fake":
      return { title: t("teamRival.habit.fake", { place: h.place, site: h.site }), facts: [], answer: h.answer && t("teamRival.answer.stayOn", { site: h.site }) };
    case "pick":
      return {
        title: t("teamRival.habit.pick", { place: h.place, clock: roundClock(h.beforeS) }),
        facts: [t("teamRival.inRounds", { n: h.n, of: h.of }), ...(h.from ? [t("teamRival.shotFrom", { name: "", place: h.from.place, n: h.from.n }).trim()] : [])],
        answer: h.answer && t("teamRival.answer.smokeFirst", { place: h.place }),
      };
    case "push":
      return { title: t("teamRival.habit.push", { place: h.place }), facts: [t("teamRival.duels", { ...h.duels })], answer: h.answer && t("teamRival.answer.pair", { place: h.answer.place }) };
    case "buy":
      return { title: t("teamRival.habit.buy", { buy: t(`teamRival.buy.${h.buy}`) }), facts: [t("teamRival.won", { n: h.won, of: h.n })], answer: null };
    case "pistols":
      return { title: t("teamRival.habit.pistols"), facts: [], answer: null };
  }
}

/** Colour of a habit's number: its side's, none when it holds on both. */
export const habitColor = (h: Habit): string => (h.kind === "buy" && h.both) || h.kind === "pistols" ? "var(--text-primary)" : SIDE_VAR[h.side];

export function habitView(t: TFunction, names: Record<string, string>, h: Habit, maps: number): HabitView {
  const { title, facts, answer } = words(t, names, h);
  return {
    // A pick is worth the duels it wins; how often they try it is said next to it.
    value: h.kind === "pick" ? `${h.duels.n}/${h.duels.of}` : `${h.n}/${h.of}`,
    unit: t(h.kind === "awp" ? AWP_UNIT[h.mode] : UNIT[h.kind]),
    title,
    facts,
    scope: h.everywhere && maps > 1 ? t("teamRival.overMaps", { n: maps }) : null,
    answer,
    ours: h.side === "CT" ? "T" : "CT",
  };
}
