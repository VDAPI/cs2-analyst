import type { TFunction } from "@/lib/i18n/translate";
import { roundClock, utilName } from "@/lib/team/breakdown-text";
import { median, USUAL_FROM, type PrepCell, type PrepLine } from "@/lib/team/prep";

/** One cell of the sheet in words, shared by the screen and the printed page. */
export interface CellView {
  moment: string;
  side: string;
  title: string;
  /** "grają 7/9" and "wygrane 6/7", always in this order; empty when there was one round. */
  figures: Array<{ label: string; value: string }>;
  /** One round only: how it ended for them. */
  result: string | null;
  /** The next thing they do, on one line. */
  second: string | null;
  facts: string[];
  nades: Array<{ type: string; name: string; who: string; clock: string; share: string | null }>;
}

export const momentName = (t: TFunction, moment: PrepCell["moment"]) => t(`teamRival.moment.${moment}`);
export const sideName = (t: TFunction, side: PrepCell["side"]) => t(side === "T" ? "teamRival.attack" : "teamRival.defend");

/** "Na B: Secret + Ramp", "2 A · 2 Outside · 1 Ramp". */
export const lineName = (t: TFunction, l: PrepLine): string =>
  l.kind === "setup" ? l.spots.map((s) => `${s.n} ${s.spot}`).join(" · ") : l.lanes.length > 0 ? t("teamRival.siteVia", { site: l.site, lanes: l.lanes.join(" + ") }) : t("teamRival.site", { site: l.site });

/** Their wins: against full buys when the other rounds were an easy win. */
const wonIn = (t: TFunction, l: Pick<PrepLine, "n" | "won" | "vsFull">) => ({ label: t(l.vsFull ? "teamRival.winsFull" : "teamRival.wins"), value: l.vsFull ? `${l.vsFull.n}/${l.vsFull.of}` : `${l.won}/${l.n}` });

/** "wejście zwykle 0:35" from three entries up; fewer are named one by one. */
function hitText(t: TFunction, l: Extract<PrepLine, { kind: "site" }>, of: number): string[] {
  if (l.hits.length === 0) return [];
  if (of === 1) return [t("teamRival.hitAt", { clock: roundClock(l.hits[0].s) })];
  // Few of these attacks got in: the clock alone would read as "they come then".
  if (l.hits.length * 2 < l.n) return [t("teamRival.hitFew", { n: l.hits.length, of: l.n, clock: l.hits.map((h) => roundClock(h.s)).join(" · ") })];
  if (l.hits.length >= USUAL_FROM) return [t("teamRival.hitUsual", { clock: roundClock(median(l.hits.map((h) => h.s))) })];
  return [t("teamRival.hitAt", { clock: l.hits.map((h) => roundClock(h.s)).join(" · ") })];
}

export function cellView(t: TFunction, names: Record<string, string>, c: PrepCell): CellView {
  const [top, next] = c.lines;
  const facts: string[] = [];
  if (top?.kind === "site") facts.push(...hitText(t, top, c.of));
  // Once out of several is chance.
  if (top?.kind === "site" && top.site && (top.faked > 1 || (c.of === 1 && top.faked > 0))) facts.push(`${t("teamRival.fakeOn", { site: top.site === "A" ? "B" : "A" })}${c.of > 1 ? ` ${top.faked}/${top.n}` : ""}`);
  if (top?.kind === "setup" && c.vsFull && c.lines.length > 0) facts.push(t("teamRival.allFull", { ...c.vsFull }));
  if (c.steady) facts.push(t(c.steady.players === 1 ? "teamRival.steady.one" : "teamRival.steady.many", { spot: c.steady.spot, players: c.steady.players, n: c.steady.n, of: c.steady.of }));
  for (const b of c.buys.slice(0, 2)) {
    const buy = t(`teamRival.buy.${b.buy}`);
    facts.push(c.of > 1 ? t("teamRival.buys", { buy, n: b.n, of: c.of }) : buy);
  }
  return {
    moment: momentName(t, c.moment),
    side: sideName(t, c.side),
    title: top ? lineName(t, top) : t(c.of === 0 ? "teamRival.empty" : c.side === "T" && c.rounds.every((r) => !r.aim) ? "teamRival.noHit" : "teamRival.mixed"),
    figures:
      c.of <= 1
        ? []
        : [
            { label: t("teamRival.plays"), value: top ? `${top.n}/${c.of}` : "—" },
            wonIn(t, top ?? { n: c.of, won: c.wins, vsFull: c.vsFull }),
          ].slice(top ? 0 : 1),
    result: c.of === 1 ? t(c.wins ? "teamRival.wonOne" : "teamRival.lostOne") : null,
    second: next ? `${lineName(t, next)} ${next.n}/${c.of}, ${wonIn(t, next).label} ${wonIn(t, next).value}` : null,
    facts,
    nades: c.nades.map((n) => ({
      type: n.type,
      name: `${n.times > 1 ? `${n.times}× ` : ""}${utilName(t, n.type)} ${n.place}`,
      who: n.by.flatMap((id) => names[id] ?? []).join(" / "),
      clock: roundClock(n.s),
      share: n.of > 1 ? `${n.n}/${n.of}` : null,
    })),
  };
}
