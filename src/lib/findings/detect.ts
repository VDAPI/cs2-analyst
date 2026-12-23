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
import type { AimMoment } from "@/lib/analysis/aim";
import { fmtClock, type GrenadeKind, type Point3, type UtilityMoment, type UtilityThrow } from "@/lib/analysis/utility";
import { lineupName, setposCommand, suggestLineup, type Lineup } from "@/lib/analysis/lineups";
import type { TacticsMoment } from "@/lib/analysis/tactics";
import { weaponLabel } from "@/lib/utils/weapons";
import type { Role } from "@/lib/roles/roles";
import type { RoleOf } from "@/lib/roles/effective";
import { FINDING_TYPES, type FindingCategory, type FindingSeverity, type FindingType } from "./catalog";

/** Bump when detectors or severities change, so stored findings are rebuilt. */
export const FINDINGS_VERSION = 6;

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
                ? "Hamowanie dopiero się zaczęło: stuknij przeciwny klawisz wcześniej, zanim wróg wejdzie w celownik."
                : `Brakowało kilkudziesięciu ms: poczekaj, aż prędkość spadnie poniżej ${m.threshold} u/s, i dopiero wtedy strzel.`,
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
            ? "Nie zaczynaj pojedynku w skoku: wyląduj i zatrzymaj się, zanim strzelisz."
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
              severity: "high",
              values: [{ label: "Prędkość peeku", value: m.value, unit: "u/s" }],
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
              detail: `Flash${where(m.land)}${when(m)}: oślepiłeś ${who || "swoich"} na łącznie ${m.value} s${m.costly ? ", oślepiony kolega dostał od wroga" : ""}`,
              advice: self && others === 0
                ? "Oślepiłeś sam siebie: odwróć się od flasha albo rzucaj go odbiciem od ściany, tak by wybuchł poza twoim polem widzenia."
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
              detail: `${GRENADE_NAME[m.grenade ?? "HE"]}${where(m.land)}${when(m)}: ${m.value} HP obrażeń w ${(m.mates?.length ?? 1) > 1 ? "kolegów" : "kolegę"}`,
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
              detail: `Śmierć${when(m)} z niewykorzystanymi granatami: ${list} (${m.value} $)`,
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
    "Bez szans na rozbrojenie schowaj się i uratuj broń; dwie kolejne rundy z karabinem są warte więcej niż ta jedna.",
  "clutch_decision:no_plant":
    "Sam z bombą przy końcu czasu: idź na plant najkrótszą drogą albo zrezygnuj wcześnie i ratuj broń, nie czekaj do zera.",
  "clutch_decision:time":
    "Po plancie w clutchu czas gra dla ciebie: schowaj się w pozycji na bombę i strzelaj dopiero, gdy CT zaczyna rozbrajać.",
  "death_with_money:last_round":
    "W ostatniej rundzie połowy kasa przepada: wydaj wszystko na utility, pancerz i najlepszą broń, albo kup koledze.",
  "death_with_money:match_end":
    "Po ostatniej rundzie meczu kasa nic nie znaczy: wydaj wszystko na utility, pancerz i najlepszą broń, albo kup koledze.",
};

const TACTICS_SEVERITY: Record<TacticsMoment["type"], (m: TacticsMoment) => FindingSeverity> = {
  untraded_death: (m) => (m.lost ? "high" : "medium"),
  missed_trade: (m) => (m.costly || m.lost ? "high" : "medium"),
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
      { advice: "Jako entry wchodzisz pierwszy, ale nie sam: poczekaj, aż support stanie 1–2 m za tobą z flashem, i dopiero wtedy bierz kontakt." },
    awp: {
      shift: 1,
      advice: "Z AWP nie bierz pierwszego kontaktu bez wsparcia: strata AWP (4750 $) boli podwójnie. Zostaw wejście entry i graj zza niego.",
    },
    support: { advice: "Nie jesteś entry tej drużyny: zanim wejdziesz pierwszy, upewnij się, że ktoś idzie tuż za tobą, albo oddaj wejście entry." },
    lurk: { advice: "Lurk nie otwiera rundy: twoja śmierć jako pierwsza zabiera drużynie info z flanki. Bierz walkę, gdy team zaczyna wejście." },
  },
  untraded_death: {
    anchor: {
      shift: -1,
      advice: "Na samotnej pozycji anchor często nie ma trade'u. Liczy się, czy kupiłeś czas: utility na wejście i cofnięcie zamiast walki do końca.",
    },
    lurk: {
      shift: -1,
      advice: "Na lurku grasz z dala od teamu z założenia: śmierć ma sens tylko z info albo fragiem. Podaj call przed walką i bij w momencie wejścia drużyny.",
    },
    entry: { advice: "Jako entry potrzebujesz tradera tuż za sobą: bez niego twoja śmierć to tylko gra w osłabieniu. Poczekaj na supportera." },
    awp: { advice: "Z AWP graj tak, żeby kolega mógł odegrać i podnieść broń: nie bierz pojedynku daleko od drużyny." },
  },
  missed_trade: {
    support: { shift: 1, advice: "Trade to twoja praca jako support: stój 400–700 u za wchodzącym i wychodź na zabójcę od razu, z innego kąta." },
    awp: { shift: -1, advice: "Z AWP trade z bliska nie jest twoją główną pracą, ale trzymaj linię na miejsce, z którego wróg zabił kolegę." },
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
    entry: { advice: "Zostałeś daleko od drużyny, choć grasz entry: twoje miejsce jest na czele wejścia, a nie na flance." },
    support: { advice: "Zostałeś daleko od drużyny, choć nie grasz lurka: trzymaj się bliżej teamu albo podaj call, zanim weźmiesz walkę sam." },
    awp: { advice: "Z AWP zostałeś daleko od drużyny: nikt nie odegra ani nie podniesie broni. Trzymaj linię, którą team może wspierać." },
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

/** Every detector, in one place. */
export function detectFindings(input: {
  mechanics: MechanicsInput[];
  aim: AimInput[];
  tactics?: TacticsInput[];
  utility?: UtilityInput[];
  utilityContext?: UtilityContext;
  /** The player's role in a round (S31); without it findings ignore roles. */
  roleOf?: RoleOf;
}): FindingDraft[] {
  const drafts = [
    ...fromMechanics(input.mechanics),
    ...fromAim(input.aim),
    ...fromTactics(input.tactics ?? []),
    ...fromUtility(input.utility ?? [], input.utilityContext),
  ];
  const roleOf = input.roleOf;
  return (roleOf ? drafts.map((d) => applyRole(d, roleOf(d.steamId, d.roundNumber))) : drafts).sort(
    (a, b) => a.roundNumber - b.roundNumber || a.tick - b.tick || a.steamId.localeCompare(b.steamId)
  );
}
