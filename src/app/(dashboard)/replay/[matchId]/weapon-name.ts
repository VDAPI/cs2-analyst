import type { TFunction } from "@/lib/i18n/format";
import { shortWeapon } from "@/lib/canvas/scene-round";
import { weaponLabel } from "@/lib/utils/weapons";

/** What a kill's weapon key or a long name becomes in a narrow row; the rest is named as on the map. */
const NARROW: Record<string, string> = {
  "SSG 08": "Scout",
  "Glock-18": "Glock",
  "CZ75-Auto": "CZ75",
  taser: "Zeus",
  smokegrenade: "smoke",
  flashbang: "flash",
  hegrenade: "HE",
  incgrenade: "molo",
  molotov: "molo",
  inferno: "molo",
  planted_c4: "C4",
  c4: "C4",
  world: "",
  worldspawn: "",
};

/** Short name of an active weapon ("AK-47", "knife_t") or a kill's weapon ("ak47"). */
export function weaponName(weapon: string, t: TFunction): string {
  const label = shortWeapon(weaponLabel(weapon.replace(/^weapon_/, "")), t("replay2d.player.knife"));
  return NARROW[label] ?? label;
}
