import type { UtilityEvent } from "@/components/maps/utility-targets";
import type { TFunction } from "@/lib/i18n/translate";

/** "$2700", "$12 300": grouped from five digits, so the columns stay narrow. */
export const money = (n: number) => "$" + (n < 10_000 ? String(n) : String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0"));

/** "1:26" on the round clock. */
export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const one = (n: number, locale: string) => (Math.round(n * 10) / 10).toLocaleString(locale === "en" ? "en-GB" : "pl-PL");

/** What the grenade did, as a number; "" when there is nothing to count. */
export function effectText(e: UtilityEvent, t: TFunction, locale: string): string {
  if (e.verdict === "team") {
    return e.teamHp > 0
      ? t("grenadesView.teamHit", { n: e.teamHp })
      : t("grenadesView.teamBlind", { s: one(e.teamBlindSec, locale) });
  }
  if (e.type === "FLASH") return e.flashed > 0 ? t("grenadesView.blind", { n: e.flashed, s: one(e.blindSec, locale) }) : "";
  if (e.damage > 0) return t("grenadesView.hp", { n: e.damage }) + (e.kills > 0 ? ` + ${t("grenadesView.kill")}` : "");
  return "";
}

/** CS2 demos run at 64 ticks a second. */
const LEAD_TICKS = 2 * 64;

/** Two seconds before the throw, so the replay shows the player line it up. */
export const replayTick = (e: UtilityEvent) => Math.max(0, (e.throwTick ?? e.tick - LEAD_TICKS) - LEAD_TICKS);
