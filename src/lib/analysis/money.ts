/**
 * What things cost and what a lost round pays in CS2 (pure).
 *
 * Prices checked 2026-12-23 (sources in `src/lib/match/economy.ts`). The loss
 * bonus rule was fitted to the cash of players who died without a kill in six
 * real demos: 96 of 100 payouts match, against 86 when a win resets the count.
 */
import type { Side } from "@/lib/utils/sideSplit";

export const RIFLE_PRICE: Record<Side, number> = { CT: 2900, T: 2700 };
const VEST_PRICE = 650;
/** The free starting pistol, as the game counts it in the equipment value. */
const STARTING_PISTOL = 200;

/** Equipment value of a full buy: rifle, vest and the starting pistol. */
export const FULL_BUY_GEAR: Record<Side, number> = {
  CT: RIFLE_PRICE.CT + VEST_PRICE + STARTING_PISTOL,
  T: RIFLE_PRICE.T + VEST_PRICE + STARTING_PISTOL,
};

const LOSS_BONUS_STEPS = [1400, 1900, 2400, 2900, 3400];

/**
 * The bonus for losing the next round of a half, after `won` (the team's
 * earlier rounds of that half, in order). A lost pistol already pays the
 * second step; each loss moves one step up, and after a win the next loss pays
 * one step less than the last one did.
 */
export function lossBonusAfter(won: boolean[]): number {
  let step = 1;
  for (const w of won) step = w ? Math.max(0, step - 2) : Math.min(step + 1, LOSS_BONUS_STEPS.length);
  return LOSS_BONUS_STEPS[Math.min(step, LOSS_BONUS_STEPS.length - 1)];
}
