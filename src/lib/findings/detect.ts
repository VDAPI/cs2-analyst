/**
 * Detectors: turn the stored analysis (MechanicsStats / AimStats moments) into
 * Findings — one detected mistake at one moment of one round, with a severity,
 * the numbers behind it and one piece of advice.
 *
 * Pure module (no DB), covered by `npm run test:findings`. Every input moment
 * was already judged by what the player could know (see aim.ts), so detectors
 * only grade and phrase it.
 *
 * Adding a detector (S12): write `fromX(rows): FindingDraft[]` next to the
 * ones below and call it in `detectFindings`.
 */
import type { MovementMoment } from "@/lib/analysis/movement";
import type { AimMoment, AimMomentCause } from "@/lib/analysis/aim";
import { fmtClock, type GrenadeKind, type MateOutcome, type Point3, type UtilityMoment, type UtilityThrow } from "@/lib/analysis/utility";
import { lineupName, setposCommand, suggestLineup, type Lineup } from "@/lib/analysis/lineups";
import type { TacticsMoment } from "@/lib/analysis/tactics";
import { weaponLabel } from "@/lib/utils/weapons";
import type { Role } from "@/lib/roles/roles";
import type { RoleOf } from "@/lib/roles/effective";
import { FINDING_TYPES, type FindingCategory, type FindingSeverity, type FindingType } from "./catalog";
import { isHiddenType } from "./hidden";

/** Bump when detectors or severities change, so stored findings are rebuilt. */
export const FINDINGS_VERSION = 8;

/** One number on a finding card ("Prędkość 180 u/s, próg 73"). */
export interface FindingValue {
  label: string;
  value: number;
  unit: string;
  /** Threshold or reference the value is judged against. */
  ref?: number;
}

export interface FindingDraft {
  type: FindingType;
  category: FindingCategory;
  steamId: string;
  severity: FindingSeverity;
  roundNumber: number;
  tick: number;
  /** Seconds since round start, freeze time included; stored as seconds since the round went live (persist.ts). */
  roundTime: number;
  /** Did it cost something (lost duel, damage taken, death, missed shot)? */
  costly: boolean;
  /** The enemy the mistake was against, to highlight in the 2D clip. */
  targetSteamId: string | null;
  values: FindingValue[];
  /** Short facts in Polish. */
  detail: string;
  /** The one piece of advice for this moment. */
  advice: string;
  /** Role the severity / advice were adjusted for (S31, ROLE_RULES); null when the role changed nothing. */
  role: Role | null;
}

export interface MechanicsInput {
  steamId: string;
  moments: MovementMoment[];
}

export interface AimInput {
  steamId: string;
  moments: AimMoment[];
}

export interface TacticsInput {
  steamId: string;
  moments: TacticsMoment[];
}

function draft(
  type: FindingType,
  base: Pick<FindingDraft, "steamId" | "severity" | "roundNumber" | "tick" | "roundTime" | "costly" | "values" | "detail"> & {
    targetSteamId?: string | null;
    advice?: string;
  }
): FindingDraft {
  const def = FINDING_TYPES[type];
  return {
    type,
    category: def.category,
    ...base,
    targetSteamId: base.targetSteamId ?? null,
    advice: base.advice ?? def.advice,
    role: null,
  };
}

// ─── Mechanics 1: moving first shots (S8) ────────────────

export function fromMechanics(rows: MechanicsInput[]): FindingDraft[] {
  const out: FindingDraft[] = [];
  for (const row of rows) {
    for (const m of row.moments) {
      const ratio = m.threshold > 0 ? m.speed / m.threshold : 1;
      const fast = m.airborne || ratio >= 2;
      const values: FindingValue[] = [
        { label: "Prędkość", value: m.speed, unit: "u/s", ref: m.threshold },
      ];
      const gun = weaponLabel(m.weapon);
      const result = m.hit ? "trafienie" : "pudło";

      if (m.strafeMs != null && m.strafeMs > 0 && !m.airborne) {
        // Was braking but fired before reaching accurate speed.
        values.push({ label: "Hamowanie", value: m.strafeMs, unit: "ms" });
        out.push(
          draft("late_strafe", {
            steamId: row.steamId,
            severity: m.hit ? "low" : fast ? "high" : "medium",
            roundNumber: m.roundNumber,
            tick: m.tick,
            roundTime: m.roundTime,
            costly: !m.hit,
            targetSteamId: m.enemy ?? null,
            values,
            detail: `${gun}: strzał po ${m.strafeMs} ms hamowania przy ${m.speed} u/s (celnie poniżej ${m.threshold}), ${result}`,
            advice:
              m.strafeMs < 60
                ? "Stuknij przeciwny klawisz wcześniej, zanim wróg wejdzie w celownik."
                : "Poczekaj ułamek sekundy, aż staniesz, i dopiero strzel.",
          })
        );
        continue;
      }

      out.push(
        draft("moving_shot", {
          steamId: row.steamId,
          severity: m.hit ? "low" : fast ? "high" : "medium",
          roundNumber: m.roundNumber,
          tick: m.tick,
          roundTime: m.roundTime,
          costly: !m.hit,
          targetSteamId: m.enemy ?? null,
          values,
          detail: m.airborne
            ? `${gun}: pierwszy strzał pojedynku w powietrzu, ${result}`
            : `${gun}: pierwszy strzał pojedynku przy ${m.speed} u/s (celnie poniżej ${m.threshold}), ${result}`,
          advice: m.airborne
            ? "Wyląduj i zatrzymaj się, zanim strzelisz."
            : undefined,
        })
      );
    }
  }
  return out;
}

// ─── Mechanics 2: aim and duels (S9) ─────────────────────

const AIM_TYPE: Record<AimMoment["type"], FindingType> = {
  crosshair: "crosshair",
  reaction: "reaction",
  spray: "spray",
  overflick: "overflick",
  dry_peek: "dry_peek",
  noise: "noise",
  jump: "jump",
  air_shot: "air_shot",
  reload: "reload",
};

/** SSG 08 is accurate at the top of a jump — jump-scouting is a technique, not a mistake. */
const JUMP_ACCURATE = new Set(["ssg08"]);

/** Advice for why it went wrong, where the catalog's one line per type would miss the point. */
const CAUSE_ADVICE: Partial<Record<AimMomentCause, string>> = {
  control: "Z bliska prowadź celownik za wrogiem i ściągaj odrzut.",
  moving: "Zatrzymaj się, zanim puścisz serię.",
  own_flash: "Rzuć flasha, który masz, i dopiero wyjdź.",
  mate_nade: "Poczekaj, aż spadnie granat kolegi.",
};

export function fromAim(rows: AimInput[]): FindingDraft[] {
  const out: FindingDraft[] = [];
  for (const row of rows) {
    for (const m of row.moments) {
      const type = AIM_TYPE[m.type];
      if (!type) continue;
      const base = {
        steamId: row.steamId,
        roundNumber: m.roundNumber,
        tick: m.tick,
        roundTime: m.roundTime,
        costly: m.costly,
        targetSteamId: m.enemy ?? null,
        detail: m.detail,
      };
      switch (m.type) {
        case "crosshair":
          out.push(
            draft(type, {
              ...base,
              severity: m.costly ? (m.value >= 30 ? "high" : "medium") : m.value >= 30 ? "medium" : "low",
              values: [{ label: "Od głowy", value: m.value, unit: "°", ref: 15 }],
              detail: `${m.detail}${m.costly ? ", przegrany pojedynek" : ""}`,
            })
          );
          break;
        case "reaction":
          out.push(
            draft(type, {
              ...base,
              severity: m.value >= 600 ? "high" : "medium",
              values: [{ label: "Reakcja", value: m.value, unit: "ms", ref: 300 }],
            })
          );
          break;
        case "spray":
          out.push(
            draft(type, {
              ...base,
              severity: m.value >= 8 ? "medium" : "low",
              values: [{ label: "Kule w serii", value: m.value, unit: "" }],
              advice: m.cause && CAUSE_ADVICE[m.cause],
            })
          );
          break;
        case "overflick":
          out.push(
            draft(type, {
              ...base,
              severity: m.costly ? "medium" : "low",
              values: [{ label: "Za daleko o", value: m.value, unit: "°" }],
            })
          );
          break;
        case "dry_peek":
          out.push(
            draft(type, {
              ...base,
              severity: m.advantage ? "high" : "medium",
              values: [{ label: "Prędkość peeku", value: m.value, unit: "u/s" }],
              advice: m.cause && CAUSE_ADVICE[m.cause],
            })
          );
          break;
        case "noise":
          out.push(
            draft(type, {
              ...base,
              severity: m.costly ? "high" : "medium",
              values: [{ label: "Bieg", value: m.value, unit: "s" }],
            })
          );
          break;
        case "jump":
          out.push(
            draft(type, {
              ...base,
              severity: m.costly ? "high" : "medium",
              values: [{ label: "Do wroga", value: m.value, unit: "u" }],
            })
          );
          break;
        case "air_shot":
          if (m.weapon && JUMP_ACCURATE.has(m.weapon)) break;
          out.push(
            draft(type, {
              ...base,
              severity: "low",
              values: [{ label: "Prędkość pionowa", value: m.value, unit: "u/s" }],
              detail: m.weapon ? `strzał w powietrzu z ${weaponLabel(m.weapon)}` : m.detail,
            })
          );
          break;
        case "reload":
          out.push(
            draft(type, {
              ...base,
              severity: m.costly ? "high" : "medium",
              values: m.value >= 0 ? [{ label: "W magazynku", value: m.value, unit: "kul" }] : [],
            })
          );
          break;
      }
    }
  }
  return out;
}

// ─── Utility (S11) ───────────────────────────────────────

export interface UtilityInput {
  steamId: string;
  moments: UtilityMoment[];
  throws: UtilityThrow[];
}

/** Map knowledge for utility findings: callouts and the lineup base. */
export interface UtilityContext {
  placeOf?: (p: Point3) => string | null;
  lineups?: Lineup[];
}

const GRENADE_NAME: Record<GrenadeKind, string> = {
  SMOKE: "smoke",
  FLASH: "flash",
  HE: "HE",
  MOLOTOV: "molotov",
  DECOY: "decoy",
};

const plural = (n: number, one: string, few: string, many: string) =>
  n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? few : many;

const pl = (n: number) => String(n).replace(".", ",");

/** "kolega ślepy 4,3 s, zginął po 1,2 s": the worst thing the player's own grenade led to (utility v4 moments). */
function mateFate(m: UtilityMoment, thrower: string): string | null {
  const rank = (o: MateOutcome) => (o.fate === "died" ? 2 : o.fate === "hit" ? 1 : 0) * (o.whileBlind === false ? 0 : 100) + o.amount;
  const o = [...(m.outcomes ?? [])].sort((a, b) => rank(b) - rank(a))[0];
  if (!o) return null;
  const self = o.steamId === thrower;
  const hurt = m.type === "team_flash" ? `${self ? "byłeś ślepy" : "kolega ślepy"} ${pl(o.amount)} s` : `kolega stracił ${o.amount} HP`;
  if (o.inFight) return `${hurt} w trakcie walki`;
  if (!o.fate || o.whileBlind === false) return hurt;
  if (o.by === thrower) return `${hurt} i zginął od twojego granatu`;
  const verb = o.fate === "died" ? (self ? "zginąłeś" : "zginął") : self ? "dostałeś" : "dostał";
  return `${hurt}, ${verb} ${o.after ? `po ${pl(o.after)} s` : "od razu"}`;
}

export function fromUtility(rows: UtilityInput[], ctx: UtilityContext = {}): FindingDraft[] {
  const out: FindingDraft[] = [];
  const where = (p?: Point3) => {
    const name = p && ctx.placeOf ? ctx.placeOf(p) : null;
    return name ? ` na ${name}` : "";
  };
  const when = (m: Pick<UtilityMoment, "clock" | "side">) =>
    `${m.clock != null ? ` o ${fmtClock(m.clock)}` : ""} jako ${m.side}`;

  for (const row of rows) {
    for (const m of row.moments) {
      const base = {
        steamId: row.steamId,
        roundNumber: m.roundNumber,
        tick: m.tick,
        roundTime: m.roundTime,
        costly: m.costly,
        targetSteamId: m.enemy ?? null,
      };
      switch (m.type) {
        case "smoke_early": {
          const place = where(m.land);
          if (m.lateBy != null) {
            out.push(
              draft("smoke_early", {
                ...base,
                severity: m.lateBy <= 10 ? "high" : "medium",
                values: [{ label: "Zgasł przed wrogiem", value: m.lateBy, unit: "s" }],
                detail: `Smoke${place}${when(m)}: zgasł ${m.lateBy} s przed tym, jak wróg tam doszedł`,
                advice:
                  m.side === "CT"
                    ? "Wróg doszedł tu dopiero, gdy smoke zgasł. Trzymaj go do pierwszego dźwięku lub info i wtedy rzuć."
                    : "Smoke zgasł, zanim ktokolwiek tam doszedł. Rzucaj go razem z wejściem teamu, nie na zapas.",
              })
            );
          } else {
            out.push(
              draft("smoke_early", {
                ...base,
                severity: "medium",
                values: [{ label: "Od startu rundy", value: m.value, unit: "s", ref: 25 }],
                detail: `Smoke${place}${when(m)}: nikogo z wrogów w zasięgu przez cały smoke, team z niego nie skorzystał`,
                advice:
                  m.side === "CT"
                    ? `${m.clock != null ? `Na ${fmtClock(m.clock)}` : "Tak wcześnie"} nikt tu jeszcze nie dochodzi. Zostań z tym smokiem do pierwszego kontaktu i rzuć go na rush, wtedy kupi teamowi czas.`
                    : "Na początku rundy ten smoke nic nie zasłaniał. Zachowaj go na wejście albo na plant.",
              })
            );
          }
          break;
        }
        case "smoke_void":
          out.push(
            draft("smoke_void", {
              ...base,
              severity: m.side === "CT" ? "medium" : "low",
              values: [{ label: "Wrogów w zasięgu", value: 0, unit: "" }],
              detail: `Smoke${where(m.land)}${when(m)}: nie zasłonił żadnego wroga i nikt z teamu z niego nie skorzystał`,
            })
          );
          break;
        case "team_flash": {
          const mates = m.mates ?? [];
          const self = mates.includes(row.steamId);
          const others = mates.filter((id) => id !== row.steamId).length;
          const who = [
            self ? "siebie" : "",
            others > 0 ? `${others} ${plural(others, "kolegę", "kolegów", "kolegów")}` : "",
          ]
            .filter(Boolean)
            .join(" i ");
          out.push(
            draft("team_flash", {
              ...base,
              severity: m.costly ? "high" : m.value >= 2.5 || others >= 2 ? "medium" : "low",
              values: [{ label: "Oślepienie swoich", value: m.value, unit: "s", ref: 1 }],
              detail: `Flash${where(m.land)}${when(m)}: ${mateFate(m, row.steamId) ?? `oślepiłeś ${who || "swoich"} na łącznie ${m.value} s`}${m.enemySec != null ? `. ${m.enemySec > 0 ? `Wrogowie ślepi ${pl(m.enemySec)} s` : "Żadnego wroga nie oślepił"}` : ""}`,
              advice: self && others === 0
                ? "Odwróć się od flasha albo rzuć go odbiciem od ściany."
                : undefined,
            })
          );
          break;
        }
        case "flash_no_peek":
          out.push(
            draft("flash_no_peek", {
              ...base,
              severity: m.value >= 3 ? "medium" : "low",
              values: [{ label: "Oślepienie wrogów", value: m.value, unit: "s" }],
              detail: `Flash${where(m.land)}${when(m)}: oślepił wrogów na ${m.value} s, ale nikt z teamu ich wtedy nie zobaczył ani nie trafił`,
            })
          );
          break;
        case "he_no_effect":
          out.push(
            draft("he_no_effect", {
              ...base,
              severity: m.costly ? "medium" : "low",
              values: m.value >= 0 ? [{ label: "Najbliższy wróg", value: m.value, unit: "u" }] : [],
              detail: `HE${where(m.land)}${when(m)}: 0 obrażeń${m.costly ? ", choć team chwilę wcześniej widział tam wroga" : ""}`,
            })
          );
          break;
        case "molotov_no_effect":
          out.push(
            draft("molotov_no_effect", {
              ...base,
              severity: m.value < 0 || m.value > 1500 ? "medium" : "low",
              values: m.value >= 0 ? [{ label: "Najbliższy wróg", value: m.value, unit: "u" }] : [],
              detail: `Molotov${where(m.land)}${when(m)}: 0 obrażeń, nikt nie stał w ogniu, team nie miał tam info o wrogu`,
            })
          );
          break;
        case "nade_team_damage":
          out.push(
            draft("nade_team_damage", {
              ...base,
              severity: m.value >= 50 ? "high" : "medium",
              targetSteamId: null,
              values: [{ label: "Obrażenia w swoich", value: m.value, unit: "HP" }],
              detail: `${GRENADE_NAME[m.grenade ?? "HE"]}${where(m.land)}${when(m)}: ${mateFate(m, row.steamId) ?? `${m.value} HP obrażeń w swoich`}`,
            })
          );
          break;
        case "death_with_utility": {
          const held = m.held ?? [];
          const list = (["SMOKE", "FLASH", "MOLOTOV", "HE"] as GrenadeKind[])
            .map((k) => ({ k, n: held.filter((h) => h === k).length }))
            .filter((x) => x.n > 0)
            .map((x) => (x.n > 1 ? `${x.n}× ${GRENADE_NAME[x.k]}` : GRENADE_NAME[x.k]))
            .join(", ");
          out.push(
            draft("death_with_utility", {
              ...base,
              severity: held.length >= 3 ? "high" : "medium",
              values: [{ label: "Niewykorzystane utility", value: m.value, unit: "$" }],
              detail:
                `Śmierć${when(m)}, w kieszeni: ${list} (${m.value} $)` +
                (m.chanceSec != null && m.knownBefore != null
                  ? `. Team znał wroga${where(m.knownAt)} ${m.knownBefore} s wcześniej, miałeś ${m.chanceSec} s na rzut`
                  : ""),
            })
          );
          break;
        }
      }
    }

    // Lineup hints: a smoke/molotov that landed off a known lineup's spot.
    if (ctx.lineups && ctx.lineups.length > 0) {
      for (const t of row.throws) {
        if (t.type !== "SMOKE" && t.type !== "MOLOTOV") continue;
        const hint = suggestLineup(t, ctx.lineups);
        if (!hint) continue;
        const name = lineupName(hint.lineup);
        out.push(
          draft("lineup_miss", {
            steamId: row.steamId,
            severity: hint.offBy >= 200 ? "medium" : "low",
            roundNumber: t.roundNumber,
            tick: t.detTick,
            roundTime: t.roundTime,
            costly: false,
            values: [{ label: "Obok celu", value: hint.offBy, unit: "u" }],
            detail: `${GRENADE_NAME[t.type]} wylądował ${hint.offBy} u od miejsca lineupu „${name}”`,
            advice: `Lineup „${name}” (${hint.lineup.samples} rzutów w bazie): ${setposCommand(hint.lineup)}${hint.lineup.technique === "jump" ? ", rzut z wyskoku (jumpthrow)" : hint.lineup.technique === "run" ? ", rzut w biegu" : ""}.`,
          })
        );
      }
    }
  }
  return out;
}

// ─── Tactics: teamplay, economy, positions (S12) ────────

/** Advice for sub-cases of a type; the catalog advice covers the rest. */
const TACTICS_ADVICE: Record<string, string> = {
  "clutch_decision:save":
    "Bez szans na rozbrojenie schowaj się i uratuj broń.",
  "clutch_decision:no_plant":
    "Sam z bombą przy końcu czasu: idź na plant najkrótszą drogą albo zrezygnuj wcześnie i ratuj broń, nie czekaj do zera.",
  "clutch_decision:time":
    "Czekaj w ukryciu, strzelaj, gdy CT zaczyna rozbrajać.",
  "death_with_money:last_round":
    "W ostatniej rundzie połowy kasa przepada: wydaj wszystko na utility, pancerz i najlepszą broń, albo kup koledze.",
  "death_with_money:match_end":
    "Po ostatniej rundzie meczu kasa nic nie znaczy: wydaj wszystko na utility, pancerz i najlepszą broń, albo kup koledze.",
};

const TACTICS_SEVERITY: Record<TacticsMoment["type"], (m: TacticsMoment) => FindingSeverity> = {
  untraded_death: (m) => (m.lost ? "high" : "medium"),
  // Serious only when the same enemy went on to kill another teammate.
  missed_trade: (m) => (m.nextKillS != null ? "high" : "medium"),
  entry_death: (m) => (m.lost ? "high" : "medium"),
  lurk_death: (m) => (m.lost ? "high" : "medium"),
  early_rotation: (m) => (m.lost ? "high" : "medium"),
  postplant_death: (m) => (m.lost ? "high" : "low"),
  retake_solo: (m) => (m.lost ? "high" : "medium"),
  clutch_decision: (m) => (m.variant === "time" ? "high" : "medium"),
  bad_force: () => "medium",
  no_drop: (m) => (m.lost ? "medium" : "low"),
  death_with_money: (m) => ((m.variant === "last_round" || m.variant === "match_end") && m.lost ? "medium" : "low"),
  predictable_position: (m) => (m.costly ? "medium" : "low"),
  isolated_aggression: (m) => (m.lost ? "high" : "medium"),
};

export function fromTactics(rows: TacticsInput[]): FindingDraft[] {
  const out: FindingDraft[] = [];
  for (const row of rows) {
    for (const m of row.moments) {
      if (!(m.type in FINDING_TYPES)) continue;
      out.push(
        draft(m.type, {
          steamId: row.steamId,
          severity: TACTICS_SEVERITY[m.type](m),
          roundNumber: m.roundNumber,
          tick: m.tick,
          roundTime: m.roundTime,
          costly: m.costly,
          targetSteamId: m.enemy ?? null,
          values: m.values,
          detail: m.detail,
          advice: m.variant ? TACTICS_ADVICE[`${m.type}:${m.variant}`] : undefined,
        })
      );
    }
  }
  return out;
}

// ─── Roles (S31) ─────────────────────────────────────────

export interface RoleRule {
  /** Severity one step up (+1) or down (-1) for this role. */
  shift?: 1 | -1;
  /** Advice for this role instead of the catalog's. */
  advice?: string;
}

/**
 * How a player's role in that round changes a finding. A role never hides a
 * mistake (an entry who dies untraded still made one); it moves the severity
 * a step where the role makes the moment more or less expected, and gives the
 * advice in the role's terms.
 */
export const ROLE_RULES: Partial<Record<FindingType, Partial<Record<Role, RoleRule>>>> = {
  entry_death: {
    entry:
      { advice: "Poczekaj, aż support z flashem stanie tuż za tobą." },
    awp: {
      shift: 1,
      advice: "Z AWP zostaw wejście entry i graj zza niego.",
    },
    support: { advice: "Oddaj pierwsze wejście entry, sam idź tuż za nim." },
    lurk: { advice: "Na lurku bierz walkę dopiero, gdy team zaczyna wejście." },
  },
  untraded_death: {
    anchor: {
      shift: -1,
      advice: "Kup czas granatem i cofnij się, zamiast walczyć do końca.",
    },
    lurk: {
      shift: -1,
      advice: "Podaj call przed walką i bij razem z wejściem teamu.",
    },
    entry: { advice: "Poczekaj na supporta tuż za sobą, zanim wejdziesz." },
    awp: { advice: "Z AWP walcz tam, gdzie kolega podniesie twoją broń." },
  },
  missed_trade: {
    support: { advice: "Idź tuż za entry i od razu odgrywaj." },
    awp: { shift: -1, advice: "Trzymaj linię na miejsce, z którego wróg zabił kolegę." },
  },
  early_rotation: {
    anchor: { shift: 1, advice: "Jako anchor nie schodzisz z bombsite'u bez info: rotują rotator i mid, ty kupujesz czas na swoim sicie." },
    rotator: { advice: "Jako rotator ruszasz na info, nie na dźwięk: poczekaj na call 3+ wrogów, bombę albo kontakt na drugim bombsicie." },
    mid: { advice: "Z midu rotuj, gdy wiesz, gdzie idą T: jedno info to za mało, żeby zostawić środek mapy pusty." },
  },
  predictable_position: {
    anchor: {
      advice: "Jako anchor zostań na bombsicie, ale co 2–3 rundy zmieniaj kąt i timing w jego obrębie: inna osłona, cofnięta pozycja, molotov zamiast peeka.",
    },
  },
  lurk_death: {
    entry: { advice: "Jako entry trzymaj się czoła wejścia, nie flanki." },
    support: { advice: "Trzymaj się teamu albo podaj call przed walką." },
    awp: { advice: "Z AWP trzymaj linię, którą team może wspierać." },
  },
};

const SEVERITY_STEPS: FindingSeverity[] = ["low", "medium", "high"];

/** The draft adjusted for the player's role in that round (unchanged when no rule applies). */
export function applyRole(d: FindingDraft, role: Role | null): FindingDraft {
  const rule = role ? ROLE_RULES[d.type]?.[role] : undefined;
  if (!role || !rule) return d;
  const step = Math.min(2, Math.max(0, SEVERITY_STEPS.indexOf(d.severity) + (rule.shift ?? 0)));
  return { ...d, severity: SEVERITY_STEPS[step], advice: rule.advice ?? d.advice, role };
}

/** Every detector, in one place. Types in hidden.ts are left out unless `includeHidden`. */
export function detectFindings(input: {
  mechanics: MechanicsInput[];
  aim: AimInput[];
  tactics?: TacticsInput[];
  utility?: UtilityInput[];
  utilityContext?: UtilityContext;
  /** The player's role in a round (S31); without it findings ignore roles. */
  roleOf?: RoleOf;
  /** Also return the types players don't see (detector tests, accuracy checks). */
  includeHidden?: boolean;
}): FindingDraft[] {
  const drafts = [
    ...fromMechanics(input.mechanics),
    ...fromAim(input.aim),
    ...fromTactics(input.tactics ?? []),
    ...fromUtility(input.utility ?? [], input.utilityContext),
  ].filter((d) => input.includeHidden || !isHiddenType(d.type));
  const roleOf = input.roleOf;
  return (roleOf ? drafts.map((d) => applyRole(d, roleOf(d.steamId, d.roundNumber))) : drafts).sort(
    (a, b) => a.roundNumber - b.roundNumber || a.tick - b.tick || a.steamId.localeCompare(b.steamId)
  );
}
