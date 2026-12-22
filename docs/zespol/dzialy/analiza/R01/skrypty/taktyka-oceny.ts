/* eslint-disable */
// @ts-nocheck
/** Werdykty z ręcznego przeglądu (kolejność = numer w taktyka-przypadki.ts, seed 20261222). P prawdziwy, W wątpliwy, F fałszywy. */
export const N: Record<string, [number, number]> = { missed_trade: [14, 14], untraded_death: [12, 12] }; // pozostałe typy: wszystkie
export const V: Record<string, string> = {
  missed_trade:    "FFFWFPWFWFFFPF" + "FFFFFFPPWFFFFF",
  untraded_death:  "PPFWFFWFFFFP" + "FPFFFFWWPFWF",
  entry_death:     "WPWWPPPPWPF" + "PPWPWFPWPPW",
  lurk_death:      "FPPP" + "PWFWFFWFW",
  postplant_death: "FFFFPWFF" + "FFFPFFWFF",
  retake_solo:     "FFWWWWFF" + "WF",
  clutch_decision: "WPFFFWFFWFFFFFP" + "PFFFWFW",
  early_rotation:  "FFFFFFFF" + "F",
  isolated_aggression: "F" + "FFP",
  predictable_position: "WWFFWFWW" + "F",
};
