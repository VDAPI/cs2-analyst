import type { UtilityEvent } from "@/components/maps/utility-targets";
import { FIRE_MIN_HP, HE_MIN_HP } from "@/lib/analysis/utility-verdict";
import type { TFunction } from "@/lib/i18n/translate";

const VERDICT_KEY = { worked: "worked", wasted: "wasted", team: "team", none: "neutral" } as const;

/** What a grenade came to; an HE that took a few HP was not empty, only under the bar. */
export const verdictText = (e: Pick<UtilityEvent, "type" | "verdict" | "damage">, t: TFunction) =>
  e.type === "HE" && e.verdict === "wasted" && e.damage > 0 ? t("grenadesView.lowHp", { hp: HE_MIN_HP }) : t(`grenadesView.${VERDICT_KEY[e.verdict]}`);

/** "$2700", "$12 300": grouped from five digits, so the columns stay narrow. */
export const money = (n: number) => "$" + (n < 10_000 ? String(n) : String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0"));

/** "1:26" on the round clock. */
export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const one = (n: number, locale: string) => (Math.round(n * 10) / 10).toLocaleString(locale === "en" ? "en-GB" : "pl-PL");

/** What the grenade did, as a number; "" when there is nothing to count. `short` is for chips. */
export function effectText(e: UtilityEvent, t: TFunction, locale: string, short = false): string {
  if (e.verdict === "team") {
    return e.teamHp > 0
      ? t("grenadesView.teamHit", { n: e.teamHp })
      : t("grenadesView.teamBlind", { s: one(e.teamBlindSec, locale) });
  }
  if (e.type === "FLASH") {
    if (e.flashed === 0) return "";
    const s = one(e.blindSec, locale);
    return e.flashed === 1 ? t("grenadesView.blindOne", { s }) : t(short ? "grenadesView.blindShort" : "grenadesView.blind", { n: e.flashed, s });
  }
  return [
    e.damage > 0 && t("grenadesView.hp", { n: e.damage }) + (e.kills > 0 ? ` + ${t("grenadesView.kill")}` : ""),
    metAtFire(e) && t("grenadesView.atFire"),
  ]
    .filter(Boolean)
    .join(", ");
}

/** A molotov that works only because an enemy stood at the fire: the few HP alone would not say why. */
export const metAtFire = (e: Pick<UtilityEvent, "type" | "verdict" | "damage" | "kills">) =>
  e.type === "MOLOTOV" && e.verdict === "worked" && e.kills === 0 && e.damage < FIRE_MIN_HP;

/** "R2 R7 ×2 R9": the rounds of these grenades in order, with a count where there were more. */
export function roundLabels(events: ReadonlyArray<Pick<UtilityEvent, "round">>): string[] {
  const n = new Map<number, number>();
  for (const e of events) n.set(e.round, (n.get(e.round) ?? 0) + 1);
  return [...n].sort(([a], [b]) => a - b).map(([round, times]) => `R${round}${times > 1 ? `\u00a0×${times}` : ""}`);
}

/** CS2 demos run at 64 ticks a second. */
const LEAD_TICKS = 2 * 64;

/** Two seconds before the throw, so the replay shows the player line it up. */
export const replayTick = (e: UtilityEvent) => Math.max(0, (e.throwTick ?? e.tick - LEAD_TICKS) - LEAD_TICKS);
