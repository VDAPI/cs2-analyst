/** The words of a lineup's row, and what tells it from the others. Pure; covered by `npm run test:lineups`. */
import { fmtClock, type ThrowTechnique } from "@/lib/analysis/utility";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { TYPE_NAME, type LineupItem } from "./types";

export const TECH_KEY: Record<ThrowTechnique, MessageKey> = {
  stand: "lineups.techStand",
  walk: "lineups.techWalk",
  run: "lineups.techRun",
  jump: "lineups.techJump",
};

/** "z wyskoku" is a jump on the spot; with a run-up it is another skill. */
export const wayKey = (technique: ThrowTechnique, onSpot: boolean): MessageKey => (technique === "jump" && !onSpot ? "lineups.techRunJump" : TECH_KEY[technique]);

/** Degrees above the horizon; negative = down. */
export const degrees = (pitch: number) => -Math.round(pitch) || 0;
/** "18° w górę". */
export const aimOf = (pitch: number, t: TFunction) => `${Math.abs(degrees(pitch))}° ${t(degrees(pitch) >= 0 ? "lineups.up" : "lineups.down")}`;

/** "kierunek 82°": the second number of its setang, which the game shows too. */
const directionOf = (yaw: number, t: TFunction) => t("lineups.direction", { n: Math.round(yaw) || 0 });

const who = (item: LineupItem) => (item.players.length > 1 ? `${item.players[0].name} +${item.players.length - 1}` : (item.players[0]?.name ?? ""));
const how = (item: LineupItem, t: TFunction) => (item.way ? t(wayKey(item.way.technique, item.setpos != null)) : item.techniques.length > 1 ? t("lineups.ways", { n: item.techniques.length }) : t("lineups.otherStart"));
const flight = (item: LineupItem, t: TFunction) => (item.meters ? t("lineups.flight", { n: item.meters }) : "");

/** What a row always says after its name: from where or, thrown and landed in one place, how far; then who (a set has the names below) and how. */
export function rowLabel(item: LineupItem, t: TFunction, roster: boolean): { name: string; from: string; second: string[] } {
  const from = item.from && item.from !== item.to ? t("lineups.from", { place: item.from }) : flight(item, t);
  return { name: `${TYPE_NAME[item.type]} ${item.to ?? ""}`.trim(), from, second: [roster ? "" : who(item), how(item, t)].filter(Boolean) };
}

/** For `tellApart`: rows that say the same get the first of these that differs. */
export function rowFacts(item: LineupItem, t: TFunction, roster: boolean) {
  const { name, from, second } = rowLabel(item, t, roster);
  return { key: item.key, name: [name, from, ...second].join("|"), facts: [flight(item, t), item.way ? aimOf(item.way.pitch, t) : "", item.clock ? fmtClock(item.clock.from) : "", item.way ? directionOf(item.way.yaw, t) : ""] };
}

/**
 * What tells rows apart that say the same ("Smoke Outside · drop · z miejsca"): the first of their
 * facts no other row of the name shares, else the first two that no other has
 * together. A row that is the only one of its name, or is like another in
 * everything, gets none: its circle still differs.
 */
export function tellApart(rows: ReadonlyArray<{ key: string; name: string; facts: readonly string[] }>): Map<string, string> {
  const byName = new Map<string, Array<(typeof rows)[number]>>();
  for (const r of rows) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);
  const out = new Map<string, string>();
  for (const same of byName.values()) {
    if (same.length < 2) continue;
    for (const r of same) {
      const known = r.facts.flatMap((f, i) => (f ? [i] : []));
      const own = [...known.map((i) => [i]), ...known.flatMap((i) => known.filter((j) => j > i).map((j) => [i, j]))].find((is) => same.every((o) => o === r || is.some((i) => o.facts[i] !== r.facts[i])));
      if (own) out.set(r.key, own.map((i) => r.facts[i]).join(" · "));
    }
  }
  return out;
}
