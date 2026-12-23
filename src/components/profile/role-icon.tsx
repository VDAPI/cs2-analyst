import { Crosshair, Footprints, HandHelping, Route, Shield, Swords, Waypoints, type LucideIcon } from "lucide-react";
import type { Role } from "@/lib/roles/roles";

const ICON: Record<Role, LucideIcon> = {
  entry: Swords,
  awp: Crosshair,
  support: HandHelping,
  lurk: Footprints,
  anchor: Shield,
  rotator: Route,
  mid: Waypoints,
};

export function RoleIcon({ role, className }: { role: Role; className?: string }) {
  const Icon = ICON[role];
  return <Icon className={className} aria-hidden />;
}
