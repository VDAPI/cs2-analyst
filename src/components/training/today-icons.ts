import { Cloud, Coins, Crosshair, Eye, Footprints, MapPin, Swords, Target, Users, type LucideIcon } from "lucide-react";

/** Icon of a finding category (and of the Sunday review); unknown ones fall back to a dumbbell where they're drawn. */
export const CATEGORY_ICON: Record<string, LucideIcon> = {
  shooting: Crosshair,
  aim: Target,
  duels: Swords,
  sound: Footprints,
  utility: Cloud,
  teamplay: Users,
  economy: Coins,
  positioning: MapPin,
  review: Eye,
};
