/**
 * Costly situations as the report's cards and clip window get them: plain JSON
 * in the reader's language, with one short fact per mistake. Pure, covered by
 * `npm run test:findings`.
 */
import { causeAdvice, causeName, causeOf, type Cause } from "@/lib/findings/causes";
import { findingDef } from "@/lib/findings/catalog";
import { RELOAD_DEATH_S, TOP_INSIGHTS, situationClip, type Insight, type Situation, type SituationKill, type SituationMatch } from "@/lib/findings/situations";
import { SEVERITY_RANK } from "@/lib/findings/report";
import { fmtRoundTime, replayHref, type FindingView } from "@/lib/findings/view";
import { mainKiller, type PlayerDeath } from "@/lib/findings/deaths";
import { weaponCounts, type BigRound } from "@/lib/findings/round-line";
import { findingClipShare, type ClipShare } from "@/lib/clips/clip";
import { normalizeWeapon } from "@/lib/analysis/movement";
import { COSTLY_AFTER_S } from "@/lib/analysis/aim";
import { weaponLabel } from "@/lib/utils/weapons";
import type { MessageKey, TFunction } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { num, type InsightNumber } from "./situation-metric";
import { isolate } from "./situation-parts";

/** One dot on the window's timeline: the mistakes of one second, or the death. */
export interface SituationPoint {
  tick: number;
  time: string;
  causes: Cause[];
  label: string;
  death: boolean;
  /** A kill of the player's best round. */
  kill?: boolean;
  target: string | null;
}

export interface SituationRow {
  cause: Cause;
  name: string;
  advice: string;
  /** The same in the terms of the player's role that round, or of what went wrong exactly; null when there is nothing to add. */
  note: string | null;
  /** "najbliższy kolega: 10,7 s biegu"; empty when the name says it all. */
  fact: string;
  count: number;
  /** The frame an insight card shows for this cause; `mate` = how far the nearest teammate was ("10,7 s"), for a player who died alone. */
  still: { tick: number; target: string | null; mate: string | null };
}

export interface SituationView {
  key: string;
  round: number;
  /** The one time of the situation: game clock at the death or the last costly mistake. */
  time: string;
  costly: boolean;
  main: Cause | null;
  /** What the demo says about the death, mistake or not. */
  facts: string[];
  /** What the round looked like when the player died; empty without a death. */
  numbers: Array<{ label: string; value: string }>;
  /** Callout where the player died. */
  place: string | null;
  /** A good round instead of a mistake: "4K", "AK-47 ×3, AWP". */
  good: { name: string; text: string } | null;
  /** `name` is empty when nobody else did it (a fall, the bomb, an own grenade). */
  death: { name: string; weapon: string; headshot: boolean } | null;
  /** The main cause first; empty for a death without a detected mistake. */
  rows: SituationRow[];
  points: SituationPoint[];
  clip: { from: number; to: number; tick: number; target: string | null; severity: FindingView["severity"] };
  /** Null when there is nothing to name the shared clip by. */
  share: ClipShare | null;
  replayHref: string;
}

/** One line of the list beside the clip: a cause, or a fact about the match when nothing was costly. */
export interface InsightView {
  id: string;
  cause: Cause | null;
  /** Red for mistakes, lime for the best round, neutral for plain facts. */
  tone: "mistake" | "good" | "plain";
  count: string;
  /** "z 6"; null when it would only repeat the count. */
  of: number | null;
  name: string;
  /** One piece of advice, or the fact in a few words. */
  advice: string;
  number: InsightNumber | null;
  /** Keys of its situations, in time order. */
  keys: string[];
  /** The one the clip opens on. */
  shown: string;
}

/** One line of the death list. */
export interface DeathView {
  /** Opens this clip. */
  key: string;
  round: number;
  time: string;
  killer: string;
  weapon: string;
  headshot: boolean;
  /** Metres to the killer; null without positions or a killer. */
  distance: number | null;
  /** The one thing worth knowing about it, a few words: "przez smoke", "pierwsza w rundzie", at least "zostało 3v4". */
  fact: string;
  side: "CT" | "T";
  /** Where the player and the killer stood, world units; the height picks the floor on Nuke and Vertigo. */
  at: { x: number; y: number; z?: number };
  from: { x: number; y: number; z?: number };
  /** Callout where the player died. */
  place: string | null;
  /** A costly mistake led to it. */
  mistake: string | null;
}

export interface SituationContext {
  t: TFunction;
  locale: Locale;
  matchId: string;
  match: SituationMatch;
  nameOf: Map<string, string>;
  /** Enemy hits the player took, in tick order. */
  hits: Array<{ roundNumber: number; tick: number; attackerSteamId: string }>;
  teamOf?: Map<string, string>;
  /** Callout at a world position of this match's map. */
  placeOf?: (p: { x: number; y: number; z: number }) => string | null;
}

/** Running speed, units a second: turns a distance into "how far away" a player understands. */
const RUN_SPEED = 250;

type Values = Pick<FindingView, "values">;
const valueOf = (f: Values, unit: string, label?: string) => f.values.find((v) => v.unit === unit && (label == null || v.label === label))?.value;

/** Seconds the nearest teammate needed to reach the player, as the finding measured it: on foot where it knows the way, else in a straight line. */
export function mateAwayS(f: Values): number | null {
  const run = valueOf(f, "s", "Dobieg kolegi");
  if (run != null) return run;
  const away = valueOf(f, "u", "Najbliższy kolega");
  return away == null ? null : Math.round(away / (RUN_SPEED / 10)) / 10;
}

/** Advice for the player's role in both languages; else what the detector says, which is Polish only. */
function noteOf(f: FindingView, { t, locale }: SituationContext): string | null {
  const key = `raport.gora.byRole.${f.type}.${f.role}`;
  const own = f.role ? t(key as MessageKey) : key;
  if (own !== key) return own;
  return locale === "pl" && f.advice && f.advice !== findingDef(f.type).advice ? f.advice : null;
}

/** Alive players more than the enemies right before the player fell; from here on "stay with the team" is no lesson. */
const BIG_LEAD = 3;

function leadBefore(s: Situation, { match, teamOf }: SituationContext): number {
  const own = teamOf?.get(s.findings[0].steamId);
  if (!own || !s.death) return 0;
  const fell = match.kills.filter((k) => k.roundNumber === s.round && k.tick < s.death!.tick);
  return fell.filter((k) => teamOf!.get(k.victimSteamId) !== own).length - fell.filter((k) => teamOf!.get(k.victimSteamId) === own).length;
}

/** What happened at one mistake, in a few words. Empty when the cause's name already says it. */
export function findingFact(f: FindingView, s: Pick<Situation, "death">, c: SituationContext): string {
  const { t } = c;
  const n = (v: number) => num(v, c.locale);
  const value = (unit: string, label?: string) => valueOf(f, unit, label);
  const first = f.values[0]?.value;
  const nameOf = (id: string | null | undefined) => {
    const name = id ? c.nameOf.get(id) : undefined;
    return name && isolate(name);
  };
  switch (f.type) {
    case "untraded_death":
    case "entry_death":
    case "lurk_death":
    case "retake_solo":
    case "isolated_aggression": {
      const away = mateAwayS(f);
      // Going alone with a man or more in hand is the mistake itself: "przy 5v1".
      const ahead = f.type === "untraded_death" ? /^przy (\d)v(\d)/.exec(f.detail) : null;
      if (ahead && away != null) return t("raport.gora.fact.aheadAlone", { score: `${ahead[1]}v${ahead[2]}`, s: n(away) });
      const team = c.teamOf?.get(f.steamId);
      if (away != null && s.death && team && mateFellBeside(c.match, { round: f.roundNumber, tick: s.death.tick, steamId: f.steamId }, (id) => c.teamOf!.get(id) === team)) return t("raport.gora.fact.mateFell", { s: n(away) });
      return away == null ? t("raport.gora.fact.alone") : t("raport.gora.fact.mateAway", { s: n(away) });
    }
    case "moving_shot":
    case "late_strafe":
    case "first_bullet":
      return f.detail.endsWith("pudło") ? t("raport.gora.fact.miss") : t("raport.gora.fact.hit");
    case "air_shot":
      return t("raport.gora.fact.inAir");
    case "dry_peek":
      return f.costly ? t("raport.gora.fact.lostDuel") : "";
    case "crosshair":
      return first == null ? "" : t("raport.gora.fact.offHead", { n: n(first) });
    case "overflick":
      return first == null ? "" : t("raport.gora.fact.overflick", { n: n(first) });
    case "reaction":
      return first == null ? "" : t("raport.gora.fact.reaction", { n: n(first) });
    case "spray":
      return first == null ? "" : t("raport.gora.fact.bullets", { n: n(first) });
    case "reload":
      return s.death && s.death.tick - f.tick <= RELOAD_DEATH_S * c.match.tickRate ? t("raport.gora.fact.reloadDeath") : first == null ? "" : t("raport.gora.fact.reload", { n: n(first) });
    case "noise":
    case "jump": {
      const until = f.tick + ((value("s") ?? 0) + COSTLY_AFTER_S) * c.match.tickRate;
      const hit = f.costly
        ? c.hits.find((h) => h.roundNumber === f.roundNumber && h.tick >= f.tick && h.tick <= until && c.nameOf.has(h.attackerSteamId))
        : undefined;
      if (hit) return t("raport.gora.fact.hitBy", { name: nameOf(hit.attackerSteamId) as string });
      return f.type === "jump" ? "" : t("raport.gora.fact.ran", { s: n(first ?? 0) });
    }
    case "missed_trade": {
      const mate = c.match.kills.find((k) => k.roundNumber === f.roundNumber && k.tick === f.tick && k.attackerSteamId === f.targetSteamId);
      const name = nameOf(mate?.victimSteamId);
      return name ? t("raport.gora.fact.mateDied", { name }) : t("raport.gora.fact.noTrade");
    }
    case "death_with_utility":
      // "… z niewykorzystanymi granatami: smoke, HE (600 $)"
      return /: (.+) \(/.exec(f.detail)?.[1] ?? "";
    case "team_flash":
      return first == null ? "" : t("raport.gora.fact.blindMates", { s: n(first) });
    case "nade_team_damage":
      return first == null ? "" : t("raport.gora.fact.mateDamage", { n: n(first) });
    case "flash_blind":
    case "flash_no_peek":
      return first == null ? "" : t("raport.gora.fact.blindEnemies", { s: n(first) });
    case "smoke_early":
      return first == null ? "" : t("raport.gora.fact.smokeEarly", { s: n(first) });
    case "smoke_void":
      return t("raport.gora.fact.smokeVoid");
    case "lineup_miss":
      return t("raport.gora.fact.offLineup");
    case "he_no_effect":
    case "molotov_no_effect":
      return t("raport.gora.fact.noDamage");
    case "early_rotation":
      return first == null ? "" : t("raport.gora.fact.beforePlant", { s: n(first) });
    case "postplant_death":
      return first == null ? "" : t("raport.gora.fact.toBoom", { s: n(first) });
    case "clutch_decision": {
      const enemies = value("", "Wrogów");
      return enemies == null ? "" : t("raport.gora.fact.versus", { n: enemies });
    }
    case "death_with_money":
      return first == null ? "" : t("raport.gora.fact.money", { n: n(first) });
    default:
      return "";
  }
}

/** What killed whom, by name: guns, grenades, the knife, a fall. */
const gun = (weapon: string, t: TFunction) => {
  if (/^(knife|bayonet)/.test(weapon)) return t("raport.gora.dead.knife");
  if (weapon.startsWith("world")) return t("raport.gora.dead.fall");
  return weaponLabel(normalizeWeapon(weapon) ?? weapon);
};

const killerName = (k: { attackerSteamId: string; attackerName: string }, victim: string) => (k.attackerSteamId === victim ? "" : k.attackerName);

export function toSituationView(s: Situation, c: SituationContext): SituationView {
  const { t, match } = c;
  const clock = (tick: number) => fmtRoundTime(s.roundTime + (tick - s.tick) / match.tickRate, s.plantTime);
  const target = s.death?.attackerSteamId ?? [...s.findings].reverse().find((f) => f.targetSteamId)?.targetSteamId ?? null;

  const rows = [s.main, ...s.causes.filter((x) => x !== s.main)].map((cause): SituationRow => {
    const mine = s.findings.filter((f) => causeOf(f.type) === cause);
    // The one that speaks for the row: costly, then the heaviest, then the last.
    const shown = [...mine].sort(
      (a, b) => Number(b.costly) - Number(a.costly) || SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.tick - a.tick
    )[0];
    const away = cause === "alone" ? mateAwayS(shown) : null;
    return {
      cause,
      name: t(causeName(cause)),
      advice: t(causeAdvice(cause)),
      note: leadBefore(s, c) >= BIG_LEAD ? null : noteOf(shown, c),
      fact: findingFact(shown, s, c),
      count: mine.length,
      still: { tick: shown.tick, target: shown.targetSteamId ?? target, mate: away == null ? null : `${num(away, c.locale)} s` },
    };
  });

  const points: SituationPoint[] = [];
  const add = (tick: number, cause: Cause | null, foe: string | null) => {
    const time = clock(tick);
    let p = points.find((x) => x.time === time);
    if (!p) points.push((p = { tick, time, causes: [], label: "", death: false, target: foe }));
    if (cause && !p.causes.includes(cause)) p.causes.push(cause);
    if (!cause) p.death = true;
  };
  for (const f of s.findings) add(f.tick, causeOf(f.type), f.targetSteamId ?? target);
  if (s.death) add(s.death.tick, null, s.death.attackerSteamId);
  points.sort((a, b) => a.tick - b.tick);
  for (const p of points) {
    p.label = [...p.causes.map((x) => t(causeName(x))), ...(p.death ? [t("raport.gora.death")] : [])].join(", ");
  }

  const known = s.findings.find((f) => causeOf(f.type) === s.main) ?? s.findings[0];
  const range = situationClip(s, match.tickRate);
  const clip = { ...range, tick: s.tick, target, severity: known.severity };
  const marks = points.map((p) => p.tick).filter((x) => x >= range.from).slice(-10);
  return {
    key: s.key,
    round: s.round,
    time: fmtRoundTime(s.roundTime, s.plantTime),
    costly: s.costly,
    main: s.main,
    facts: [],
    numbers: [],
    place: null,
    good: null,
    death: s.death ? { name: killerName(s.death, s.findings[0].steamId), weapon: gun(s.death.weapon, t), headshot: s.death.headshot } : null,
    rows,
    points,
    clip,
    share: { ...findingClipShare({ ...known, tick: s.tick, targetSteamId: target }, { before: 0, after: 1 }), ...range, segments: [{ from: range.from, to: range.to }], marks, follow: true },
    replayHref: replayHref(c.matchId, { id: known.id, steamId: known.steamId, roundNumber: s.round, tick: range.from }),
  };
}

/** A teammate who fell this shortly before the player and this close (units) was still with them. */
const FELL_WITH_S = 15;
const FELL_WITH_UNITS = 1200;

/** Did a teammate fall next to the player just before their own death? Then they weren't alone all along. */
function mateFellBeside(
  { kills, tickRate }: Pick<SituationMatch, "kills" | "tickRate">,
  death: { round: number; tick: number; steamId: string },
  isMate: (steamId: string) => boolean
): boolean {
  const at = (k: SituationKill) => [k.victimPosX ?? NaN, k.victimPosY ?? NaN] as const;
  const own = kills.find((k) => k.roundNumber === death.round && k.tick === death.tick && k.victimSteamId === death.steamId);
  if (!own) return false;
  const [x, y] = at(own);
  return kills.some(
    (k) =>
      k.roundNumber === death.round && k !== own && isMate(k.victimSteamId) && k.tick <= own.tick && k.tick >= own.tick - FELL_WITH_S * tickRate &&
      Math.hypot(at(k)[0] - x, at(k)[1] - y) <= FELL_WITH_UNITS
  );
}

/**
 * The situation "you die alone" opens on, out of the examples `shownSituations`
 * finds equally plain: a lost round before a won one, nobody fell next to the
 * player just before, then the teammates farthest away. `taken` = what the other cards already show.
 */
export function plainestAlone(
  { situations }: Pick<Insight, "situations">,
  shown: string,
  taken: string[],
  { kills, tickRate }: Pick<SituationMatch, "kills" | "tickRate">,
  isMate: (steamId: string) => boolean,
  wonRound: (round: number) => boolean = () => false
): string {
  const now = situations.find((s) => s.key === shown);
  if (now?.main !== "alone") return shown;
  const like = situations.filter(
    (s) => s.main === now.main && s.causes.length === now.causes.length && (s.death != null) === (now.death != null) && (s === now || !taken.includes(s.key))
  );
  const hadMate = (s: Situation) => s.death != null && mateFellBeside({ kills, tickRate }, { round: s.round, tick: s.death.tick, steamId: s.findings[0].steamId }, isMate);
  const away = (s: Situation) => Math.max(0, ...s.findings.filter((f) => causeOf(f.type) === "alone").map((f) => mateAwayS(f) ?? 0));
  return [...like].sort((a, b) => Number(wonRound(a.round)) - Number(wonRound(b.round)) || Number(hadMate(a)) - Number(hadMate(b)) || away(b) - away(a))[0].key;
}

/** Seconds of play before a death that has no mistake to start from. */
const DEATH_LEAD_S = 6;

const deathFacts = ({ kill, first, tradedAfter }: PlayerDeath, { t, locale }: SituationContext): string[] => [
  ...(first ? [t("raport.gora.dead.first")] : []),
  ...(tradedAfter != null ? [t("raport.gora.dead.traded", { s: num(Math.round(tradedAfter * 10) / 10, locale) })] : []),
  ...(kill.throughSmoke ? [t("raport.gora.dead.smoke")] : []),
  ...(kill.wallbang ? [t("raport.gora.dead.wall")] : []),
];

/** The one fact of a row, the rarest first; a plain death says how the round stood after it. */
const rowFact = (d: PlayerDeath, c: SituationContext) => {
  const { kill } = d;
  const [first] = deathFacts(kill.throughSmoke || kill.wallbang ? { ...d, first: false, tradedAfter: null } : d, c);
  return first ?? c.t("raport.smierci.left", { score: `${d.alive[0]}v${d.alive[1]}` });
};

/** `alone`: the mistake already says that nobody traded the death. */
const deathNumbers = (d: PlayerDeath, { t, locale }: SituationContext, alone = false) => [
  ...(d.distance != null ? [{ label: t("raport.gora.dead.distance"), value: `${num(Math.round(d.distance), locale)} m` }] : []),
  { label: t("raport.gora.dead.alive"), value: `${d.alive[0]}v${d.alive[1]}` },
  ...(d.frags > 0 ? [{ label: t("raport.gora.dead.frags"), value: String(d.frags) }] : []),
  ...(alone
    ? []
    : [{ label: t("raport.gora.dead.trade"), value: d.tradedAfter == null ? t("raport.gora.dead.noTrade") : `${num(Math.round(d.tradedAfter * 10) / 10, locale)} s` }]),
];

/**
 * The death list, and a clip for every death. A death that ends a situation
 * opens the situation's own clip; the others get one from shortly before it.
 */
export function toDeathViews(
  deaths: PlayerDeath[],
  situations: SituationView[],
  steamId: string,
  /** Tick every round went live. */
  startOf: Map<number, number>,
  c: SituationContext
): { list: DeathView[]; clips: SituationView[] } {
  const { t, match } = c;
  // Killed after the bomb went off or the round was won: the game clock says nothing there.
  const late = (d: PlayerDeath) => d.kill.tick > (match.ends?.get(d.kill.roundNumber) ?? Infinity);
  const clips: SituationView[] = [];
  const list = deaths.map((d): DeathView => {
    const { kill } = d;
    const place = kill.victimPosX == null || kill.victimPosY == null ? null : (c.placeOf?.({ x: kill.victimPosX, y: kill.victimPosY, z: kill.victimPosZ ?? 0 }) ?? null);
    // The numbers of the death already say whether it was traded.
    const shown = deathFacts({ ...d, tradedAfter: null }, c);
    const known = situations.find((s) => s.key === d.key);
    const weapon = gun(kill.weapon, t);
    const alone = kill.attackerSteamId === steamId;
    const killer = alone ? t("raport.smierci.alone") : kill.attackerName;
    if (known) {
      Object.assign(known, { facts: shown, numbers: deathNumbers(d, c, known.rows.some((r) => r.cause === "alone")), place });
    } else {
      const start = startOf.get(kill.roundNumber) ?? kill.tick;
      const plant = match.plants.get(kill.roundNumber);
      const live = (tick: number) => (tick - start) / match.tickRate;
      const time = late(d) ? t("raport.gora.dead.late") : fmtRoundTime(Math.max(0, live(kill.tick)), plant == null ? null : live(plant));
      const from = Math.max(0, start, kill.tick - DEATH_LEAD_S * match.tickRate);
      const range = situationClip({ from, to: kill.tick }, match.tickRate);
      clips.push({
        key: d.key,
        round: kill.roundNumber,
        time,
        costly: false,
        main: null,
        facts: shown,
        numbers: deathNumbers(d, c),
        place,
        good: null,
        death: { name: killerName(kill, steamId), weapon, headshot: kill.headshot },
        rows: [],
        points: [{ tick: kill.tick, time, causes: [], label: t("raport.gora.death"), death: true, target: kill.attackerSteamId }],
        clip: { ...range, tick: kill.tick, target: kill.attackerSteamId, severity: "low" },
        share: null,
        replayHref: `/replay/${c.matchId}?round=${kill.roundNumber}&tick=${range.from}&player=${steamId}`,
      });
    }
    return {
      key: d.key,
      round: kill.roundNumber,
      time: known?.time ?? clips[clips.length - 1].time,
      killer,
      weapon,
      headshot: kill.headshot,
      distance: d.distance == null || alone ? null : Math.round(d.distance),
      fact: rowFact(d, c),
      side: d.side,
      at: { x: kill.victimPosX ?? 0, y: kill.victimPosY ?? 0, z: kill.victimPosZ },
      from: { x: kill.attackerPosX ?? 0, y: kill.attackerPosY ?? 0, z: kill.attackerPosZ },
      place,
      mistake: known?.costly ? known.rows[0].name : null,
    };
  });
  return { list, clips };
}

const BEST_LEAD_S = 3;

/** A clip of a round with several kills: from shortly before the first kill, at most as long as any other. */
export function toBigRoundView(best: BigRound, steamId: string, startOf: Map<number, number>, c: SituationContext): SituationView {
  const { t, match } = c;
  const start = startOf.get(best.round);
  const plant = match.plants.get(best.round);
  const last = best.kills[best.kills.length - 1];
  const live = (tick: number) => (tick - (start ?? tick)) / match.tickRate;
  const clock = (tick: number) => (start == null ? "" : fmtRoundTime(Math.max(0, live(tick)), plant == null ? null : live(plant)));
  const range = situationClip({ from: best.kills[0].tick - BEST_LEAD_S * match.tickRate, to: last.tick }, match.tickRate);
  return {
    key: `K${best.round}-${best.kills[0].tick}`,
    round: best.round,
    time: clock(last.tick),
    costly: false,
    main: null,
    facts: [],
    numbers: [],
    place: null,
    good: { name: `${best.kills.length}K`, text: weaponCounts(best.kills, (w) => gun(w, t)) },
    death: null,
    rows: [],
    points: best.kills.map((k) => ({ tick: k.tick, time: clock(k.tick), causes: [], label: gun(k.weapon, t), death: false, kill: true, target: k.victimSteamId })),
    clip: { ...range, tick: last.tick, target: last.victimSteamId, severity: "low" },
    share: null,
    replayHref: `/replay/${c.matchId}?round=${best.round}&tick=${range.from}&player=${steamId}`,
  };
}

/** Fewer rounds or deaths of a kind than this are no pattern. */
const MIN_PATTERN = 2;
const MULTI_KILLS = 3;

/** Clips of the rounds with 3 kills or more, the best first: what is worth watching when nothing went wrong. */
export const bestClips = (big: Array<{ round: BigRound; view: SituationView }>): string[] =>
  big.filter((x) => x.round.kills.length >= MULTI_KILLS).map((x) => x.view.key);

/**
 * What the first tab leads with when no mistake cost anything: the player's
 * best round, then what the deaths have in common, and for a player who hardly
 * died the other big rounds. Facts only, no advice.
 */
export function calmTracks(
  /** `bigRounds` with their clips, the best first. */
  big: Array<{ round: BigRound; view: SituationView }>,
  deaths: PlayerDeath[],
  { t }: SituationContext
): InsightView[] {
  const line = (id: string, name: string, keys: string[], advice: string, over: Partial<InsightView> = {}): InsightView =>
    ({ id, cause: null, tone: "plain", count: String(keys.length), of: null, name, advice, number: null, keys, shown: keys[0], ...over });
  const alike = (id: string, name: string, list: PlayerDeath[], advice: string) =>
    list.length < MIN_PATTERN ? [] : [line(id, name, list.map((d) => d.key), advice, { of: deaths.length })];
  const weapons = (list: PlayerDeath[]) => weaponCounts(list.map((d) => d.kill), (w) => gun(w, t));
  const [best, ...others] = big;
  const multi = others.filter((x) => x.round.kills.length >= MULTI_KILLS).sort((a, b) => a.round.round - b.round.round);
  const killer = mainKiller(deaths);
  const from = deaths.filter((d) => d.kill.attackerName === killer?.name);
  const first = deaths.filter((d) => d.first);
  return [
    ...(best ? [line("best", t("raport.gora.fix.best"), [best.view.key], best.view.good?.text ?? "", { tone: "good", count: `${best.round.kills.length}K` })] : []),
    ...alike("killer", t("raport.gora.fix.killer", { name: killer?.name ?? "" }), from, weapons(from)),
    ...alike("first", t("raport.gora.fix.first"), first, t("raport.gora.fix.traded", { n: first.filter((d) => d.tradedAfter != null).length })),
    ...(multi.length === 1 ? [line("multi", t("raport.gora.fix.second"), [multi[0].view.key], multi[0].view.good?.text ?? "", { count: `${multi[0].round.kills.length}K` })] : []),
    ...(multi.length > 1 ? [line("multi", t("raport.gora.fix.multi"), multi.map((x) => x.view.key), t("raport.gora.fix.multiText"))] : []),
    ...alike("untraded", t("raport.gora.fix.untraded"), deaths.filter((d) => d.tradedAfter == null), t("raport.gora.fix.untradedText")),
    ...(deaths.length === 1 ? [line("only", t("raport.gora.fix.only"), [deaths[0].key], [killerName(deaths[0].kill, deaths[0].kill.victimSteamId), weapons(deaths)].filter(Boolean).join(", "))] : []),
  ].slice(0, TOP_INSIGHTS);
}
