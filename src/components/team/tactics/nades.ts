import type { BoardUtility } from "@/lib/team/board";

export const NADE_LABEL: Record<BoardUtility, string> = { SMOKE: "Smoke", FLASH: "Flash", MOLOTOV: "Molotov", HE: "HE" };
/** How a grenade is written everywhere, in its own colour. */
export const NADE_MARK: Record<BoardUtility, string> = { SMOKE: "S", FLASH: "F", MOLOTOV: "M", HE: "HE" };
/** The key that picks it. */
export const NADE_KEY: Record<BoardUtility, string> = { SMOKE: "S", FLASH: "F", MOLOTOV: "M", HE: "H" };
