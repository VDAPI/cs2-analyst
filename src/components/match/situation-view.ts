/**
 * Costly situations as the report's cards and clip window get them: plain JSON
 * in the reader's language, with one short fact per mistake. Pure, covered by
 * `npm run test:findings`.
 */
import { causeAdvice, causeName, causeOf, type Cause } from "@/lib/findings/causes";
import { RELOAD_DEATH_S, situationClip, type Situation, type SituationMatch } from "@/lib/findings/situations";
import { SEVERITY_RANK } from "@/lib/findings/report";
import { fmtRoundTime, replayHref, type FindingView } from "@/lib/findings/view";
import { findingClipShare, type ClipShare } from "@/lib/clips/clip";
import { normalizeWeapon } from "@/lib/analysis/movement";
import { COSTLY_AFTER_S } from "@/lib/analysis/aim";
import { weaponLabel } from "@/lib/utils/weapons";
import type { TFunction } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";
import { num } from "./situation-metric";
import { isolate } from "./situation-parts";

/** One dot on the window's timeline: the mistakes of one second, or the death. */
export interface SituationPoint {
  tick: number;
  time: string;
  causes: Cause[];
  label: string;
  death: boolean;
  target: string | null;
}

export interface SituationRow {
  cause: Cause;
  name: string;
  advice: string;
  /** "kolega 10,7 s dalej"; empty when the name says it all. */
  fact: string;
  count: number;
  /** The frame an insight card shows for this cause. */
  still: { tick: number; target: string | null };
}

export interface SituationView {
  key: string;
  round: number;
  /** The one time of the situation: game clock at the death or the last costly mistake. */
  time: string;
  costly: boolean;
  main: Cause;
  death: { name: string; weapon: string; headshot: boolean } | null;
  /** The main cause first. */
  rows: SituationRow[];
  points: SituationPoint[];
  clip: { from: number; to: number; tick: number; target: string | null; severity: FindingView["severity"] };
  share: ClipShare;
  replayHref: string;
}

export interface SituationContext {
  t: TFunction;
  locale: Locale;
  matchId: string;
  match: SituationMatch;
  nameOf: Map<string, string>;
  /** Enemy hits the player took, in tick order. */
  hits: Array<{ roundNumber: number; tick: number; attackerSteamId: string }>;
}

/** Running speed, units a second: turns a distance into "how far away" a player understands. */
const RUN_SPEED = 250;

/** What happened at one mistake, in a few words. Empty when the cause's name already says it. */
export function findingFact(f: FindingView, s: Pick<Situation, "death">, c: SituationContext): string {
  const { t } = c;
  const n = (v: number) => num(v, c.locale);
  const value = (unit: string, label?: string) => f.values.find((v) => v.unit === unit && (label == null || v.label === label))?.value;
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
      const away = value("u", "Najbliższy kolega");
      return away == null ? t("raport.gora.fact.alone") : t("raport.gora.fact.mateAway", { s: n(Math.round(away / (RUN_SPEED / 10)) / 10) });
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

const gun = (weapon: string) => {
  const w = normalizeWeapon(weapon);
  return w ? weaponLabel(w) : weapon.toUpperCase();
};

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
    return {
      cause,
      name: t(causeName(cause)),
      advice: t(causeAdvice(cause)),
      fact: findingFact(shown, s, c),
      count: mine.length,
      still: { tick: shown.tick, target: shown.targetSteamId ?? target },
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
    death: s.death ? { name: s.death.attackerName, weapon: gun(s.death.weapon), headshot: s.death.headshot } : null,
    rows,
    points,
    clip,
    share: { ...findingClipShare({ ...known, tick: s.tick, targetSteamId: target }, { before: 0, after: 1 }), ...range, marks, follow: true },
    replayHref: replayHref(c.matchId, { id: known.id, steamId: known.steamId, roundNumber: s.round, tick: range.from }),
  };
}
