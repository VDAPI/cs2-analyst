import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { roundClock } from "@/lib/team/breakdown-text";
import { EARLY_ENTRY_S, type Habit } from "@/lib/team/habits";
import { median } from "@/lib/team/prep";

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
  push: "teamRival.unit.roundsCt",
  buy: "teamRival.unit.times",
  pistols: "teamRival.unit.pistols",
};

const SIGN = { nukeSecret: "signNukeSecret", infernoB: "signInfernoB" } as const;

function words(t: TFunction, names: Record<string, string>, h: Habit): { title: string; facts: string[]; answer: string | null } {
  const early = roundClock(EARLY_ENTRY_S);
  switch (h.kind) {
    case "aim": {
      const against = h.answer && h.answer.site === h.site;
      const other = h.site === "A" ? "B" : "A";
      return {
        title: h.answer && !against ? t("teamRival.habit.aimWrong", { site: h.site, other }) : h.lanes.length > 0 ? t("teamRival.habit.aimVia", { site: h.site, lanes: h.lanes.join(" + ") }) : t("teamRival.habit.aim", { site: h.site }),
        facts: [t("teamRival.won", { n: h.won, of: h.n }), ...(h.other ? [t("teamRival.second", { name: t("teamRival.siteOther", { site: other }), ...h.other })] : [])],
        answer: h.answer && t("teamRival.answer.stack", { site: h.answer.site }),
      };
    }
    case "tempo":
      return {
        title: t(h.pace === "slow" ? "teamRival.habit.slow" : h.pace === "fast" ? "teamRival.habit.fast" : "teamRival.habit.tempo", { clock: early }),
        facts: [t("teamRival.earliest", { clock: roundClock(h.times[0]) }), t("teamRival.usually", { clock: roundClock(median(h.times)) })],
        answer: h.answer && t("teamRival.answer.noEarlyRotation", { clock: early }),
      };
    case "awp":
      return {
        title: h.steamId ? t("teamRival.habit.awp", { name: names[h.steamId] ?? "" }) : t("teamRival.habit.noAwp"),
        facts: [...(h.spot ? [t("teamRival.awpSpot", { ...h.spot })] : []), ...(h.steamId && h.attack.of > 0 ? [t("teamRival.awpAttack", { ...h.attack })] : [])],
        answer: h.answer && t("teamRival.answer.longAngles"),
      };
    case "window":
      return {
        title: t("teamRival.habit.window", { place: h.place, clock: roundClock(h.clearS) }),
        facts: [h.again === 0 ? t("teamRival.noSecond") : t("teamRival.again", { n: h.again, of: h.n }), ...(h.alone ? [t("teamRival.alone", { ...h.alone })] : [])],
        answer: h.answer && t("teamRival.answer.goAfter", { place: h.answer.place, clock: roundClock(h.answer.s) }),
      };
    case "sign":
      return {
        title: t(`teamRival.habit.${SIGN[h.sign]}`),
        facts: [...(h.sign === "nukeSecret" ? [t("teamRival.by", { clock: "1:40" })] : []), t("teamRival.without", { ...h.without })],
        answer: h.answer && t(`teamRival.answer.${SIGN[h.answer.key]}`),
      };
    case "push":
      return { title: t("teamRival.habit.push", { place: h.place }), facts: [t("teamRival.duels", { ...h.duels })], answer: h.answer && t("teamRival.answer.pair", { place: h.answer.place }) };
    case "buy":
      return { title: t("teamRival.habit.buy", { buy: t(`teamRival.buy.${h.buy}`) }), facts: [t("teamRival.won", { n: h.won, of: h.n })], answer: null };
    case "pistols":
      return { title: t("teamRival.habit.pistols"), facts: [], answer: null };
  }
}

export function habitView(t: TFunction, names: Record<string, string>, h: Habit, maps: number): HabitView {
  const { title, facts, answer } = words(t, names, h);
  return {
    value: `${h.n}/${h.of}`,
    unit: t(UNIT[h.kind]),
    title,
    facts,
    scope: h.everywhere && maps > 1 ? t("teamRival.overMaps", { n: maps }) : null,
    answer,
    // Long angles without an AWP against us are held while they attack.
    ours: h.kind === "awp" && h.answer ? "CT" : h.side === "CT" ? "T" : "CT",
  };
}
