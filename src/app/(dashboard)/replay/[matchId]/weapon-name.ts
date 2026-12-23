import type { TFunction } from "@/lib/i18n/format";
import { weaponLabel } from "@/lib/utils/weapons";

/** Names that would push the nick out of a narrow row. */
const SHORT: Record<string, string> = {
  "Desert Eagle": "Deagle",
  "Dual Berettas": "Dualies",
  "SSG 08": "Scout",
  "Galil AR": "Galil",
  "Glock-18": "Glock",
  "CZ75-Auto": "CZ75",
  "R8 Revolver": "R8",
  "PP-Bizon": "Bizon",
  "Zeus x27": "Zeus",
  taser: "Zeus",
  "Smoke Grenade": "Smoke",
  smokegrenade: "Smoke",
  Flashbang: "Flash",
  flashbang: "Flash",
  "High Explosive Grenade": "HE",
  hegrenade: "HE",
  "Incendiary Grenade": "Molotov",
  incgrenade: "Molotov",
  molotov: "Molotov",
  inferno: "Molotov",
  "Decoy Grenade": "Decoy",
  decoy: "Decoy",
  "C4 Explosive": "C4",
  c4: "C4",
  planted_c4: "C4",
};
const KNIFE = /knife|bayonet|karambit|daggers/i;

/** Short name of an active weapon ("AK-47", "knife_t") or a kill's weapon ("ak47"). */
export function weaponName(weapon: string, t: TFunction): string {
  const w = weapon.replace(/^weapon_/, "");
  if (KNIFE.test(w)) return t("replay2d.player.knife");
  if (w === "world" || w === "worldspawn") return "";
  const label = weaponLabel(w);
  return SHORT[label] ?? label;
}
