import type { TFunction } from "@/lib/i18n/translate";
import { roundClock, utilName } from "@/lib/team/breakdown-text";
import type { PrepCell, PrepLine } from "@/lib/team/prep";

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

export function cellView(t: TFunction, names: Record<string, string>, c: PrepCell): CellView {
  const [top, next] = c.lines;
  const facts: string[] = [];
  if (top?.kind === "site" && top.hitS != null) facts.push(t(c.of > 1 ? "teamRival.hitUsual" : "teamRival.hitAt", { clock: roundClock(top.hitS) }));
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
            { label: t("teamRival.wins"), value: top ? `${top.won}/${top.n}` : `${c.wins}/${c.of}` },
          ].slice(top ? 0 : 1),
    result: c.of === 1 ? t(c.wins ? "teamRival.wonOne" : "teamRival.lostOne") : null,
    second: next ? t("teamRival.second", { name: lineName(t, next), n: next.n, of: c.of, won: next.won }) : null,
    facts,
    nades: c.nades.map((n) => ({
      type: n.type,
      name: `${n.times > 1 ? `${n.times}× ` : ""}${utilName(t, n.type)} ${n.place}`,
      who: names[n.by] ?? "",
      clock: roundClock(n.s),
      share: n.of > 1 ? `${n.n}/${n.of}` : null,
    })),
  };
}
