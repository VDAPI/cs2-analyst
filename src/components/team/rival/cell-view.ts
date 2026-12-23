import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { roundClock, utilName } from "@/lib/team/breakdown-text";
import { playLanes, playName, playOf, type Play } from "@/lib/team/plays";
import { PERCENT_FROM, cellHead, type CellHead, type PrepCell } from "@/lib/team/prep";

/** One cell of the sheet in words, shared by the screen and the printed page. */
export interface CellView {
  moment: string;
  side: string;
  kind: CellHead["kind"];
  /** "3/3", "40%"; one round is "1". Null when there is no number to give. */
  value: string | null;
  unit: string;
  title: string;
  facts: string[];
  nades: Array<{ type: string; text: string }>;
}

const fullName = (t: TFunction, p: Play) => (p.lanes.length > 0 ? `${playName(t, p)}: ${playLanes(p)}` : playName(t, p));

export const momentName = (t: TFunction, moment: PrepCell["moment"]) => t(`teamRival.moment.${moment}`);
export const sideName = (t: TFunction, side: PrepCell["side"]) => t(side === "T" ? "teamRival.attack" : "teamRival.defend");

export function cellView(t: TFunction, locale: Locale, map: string, c: PrepCell): CellView {
  const head = cellHead(c);
  const sample = c.sample && c.side === "T" ? playOf(map, c.sample) : null;
  const setup = c.setup ?? c.sample?.setup;
  const setupText = setup ? t("teamRival.setup", { a: setup.A, mid: setup.mid, b: setup.B }) : null;
  // What the shown round was, when the headline is not that.
  const example = c.side === "CT" ? setupText : sample && fullName(t, sample);

  const title = {
    play: () => (c.play ? fullName(t, c.play.play) : ""),
    site: () => t("teamRival.onSite", { site: c.site?.site ?? "" }),
    setup: () => setupText ?? "",
    noHit: () => t("teamRival.noHit"),
    mixed: () => t("teamRival.mixed"),
    example: () => (sample?.kind === "none" ? t("teamRival.noHit") : example) ?? t("teamRival.empty"),
    empty: () => t("teamRival.empty"),
  }[head.kind]();

  const facts: string[] = [];
  // Right under the statement, so it counts the rounds the statement is about.
  if (c.of === 1) facts.push(head.won ? t("teamRival.wonOne") : t("teamRival.lostOne"));
  else if (c.of > 1) facts.push(t("teamRival.won", { n: head.won, of: head.kind === "mixed" ? head.of : head.n }));
  for (const s of c.lone) facts.push(t("teamRival.lone", { ...s }));
  if (head.kind === "mixed" && example) facts.push(t("teamRival.forExample", { name: example }));
  if (head.kind === "site" && c.play) facts.push(t("teamRival.often", { name: fullName(t, c.play.play), n: c.play.n, of: c.hits }));
  if (head.kind === "site" && !c.play && example) facts.push(t("teamRival.forExample", { name: example }));
  for (const b of c.buys.slice(0, 2)) {
    const buy = t(`teamRival.buy.${b.buy}`);
    facts.push(c.of > 1 ? t("teamRival.buys", { buy, n: b.n, of: c.of }) : buy);
  }
  if (head.kind === "play" && c.site && c.site.n > head.n) facts.push(t("teamRival.siteShare", { site: c.site.site, n: c.site.n, of: c.hits }));
  const hitS = head.kind === "play" ? c.play?.hitS : head.kind === "example" ? c.sample?.hitS : null;
  if (hitS != null) facts.push(t("teamRival.hitAt", { clock: roundClock(hitS) }));
  const noHit = c.of - c.hits;
  if (c.side === "T" && c.hits > 0 && noHit >= 2 && noHit * 3 >= c.of) facts.push(t("teamRival.noHitShare", { n: noHit, of: c.of }));

  const percent = head.of >= PERCENT_FROM;
  const share = `${head.n}/${head.of}`;
  // Under a bare "3/3" the unit says what was counted: next to "won 0/3" it would read as a score.
  const unit =
    head.kind === "mixed" || head.kind === "example"
      ? t(`teamRival.unitRound.${pluralForm(locale, head.of)}`)
      : percent
        ? `${share} ${head.kind === "site" ? t("teamRival.unitHits") : t("teamRival.unitRound.many")}`
        : t(head.kind === "site" ? "teamRival.unitHits" : "teamRival.unitDid");
  return {
    moment: momentName(t, c.moment),
    side: sideName(t, c.side),
    kind: head.kind,
    value: head.kind === "empty" ? null : head.kind === "example" ? "1" : head.kind === "mixed" ? String(head.of) : percent ? `${Math.round((head.n / head.of) * 100)}%` : share,
    unit,
    title,
    facts,
    nades: nadeTexts(t, c),
  };
}

/** The grenades drawn on the map, in words; two of a kind on one place are one entry. */
function nadeTexts(t: TFunction, c: PrepCell): CellView["nades"] {
  const count = new Map<string, { type: string; name: string; n: number }>();
  for (const n of c.nades) {
    const name = `${utilName(t, n.type)} ${n.place}`;
    const seen = count.get(name);
    if (seen) seen.n++;
    else count.set(name, { type: n.type, name, n: 1 });
  }
  return [...count.values()].map((x) => ({ type: x.type, text: x.n > 1 ? `${x.n}× ${x.name}` : x.name }));
}
