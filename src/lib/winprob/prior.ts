/**
 * The win-probability models that ship with the app (S14), both fitted on the
 * ESTA pro dataset by ml/fit_prior_esta.py (sources in the JSON):
 *
 * - PRIOR_MODEL scores rounds until the trainer (ml/) has a better one from
 *   CS2 pro demos. The trainer reads the same JSON to compare against it.
 * - CHECK_MODEL is a second, simpler model: a finding's cost is only shown
 *   when both agree on it (reliability.ts MAX_MODEL_GAP). The trainer refits
 *   its terms as the "logistic" candidate.
 */
import { createHash } from "crypto";
import check from "./check-model.json";
import prior from "./prior-model.json";
import type { WinProbModelSpec } from "./model";

export const PRIOR_MODEL = prior as unknown as WinProbModelSpec;
export const CHECK_MODEL = check as unknown as WinProbModelSpec;

/**
 * The prior's model id: changes with its numbers, so finding costs and pro
 * situations scored by an older prior are rescored like after a retrain.
 */
export const PRIOR_ID = `prior-${createHash("sha1").update(JSON.stringify(prior)).digest("hex").slice(0, 8)}`;

/** Where the prior's numbers come from (shown on /admin/ml). */
export const PRIOR_SOURCES: string[] = prior.sources;
