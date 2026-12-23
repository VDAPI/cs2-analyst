import type { Role } from "@/lib/roles/roles";
import type { RoleSide } from "@/lib/roles/effective";
import { cn } from "@/lib/utils/cn";
import { RoleIcon } from "./role-icon";

const TONE = {
  T: "bg-[var(--t-gold-muted)] text-[var(--t-gold)]",
  CT: "bg-[var(--ct-blue-muted)] text-[var(--ct-blue)]",
  both: "bg-[var(--accent-muted)] text-[var(--accent-hover)]",
} as const;

/** A role as on the public profile: the icon and the side's colour; `side` null = the same on both. */
export function RoleTag({ side, role, label }: { side: RoleSide | null; role: Role; label: string }) {
  return (
    <span className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 font-display text-sm font-semibold", TONE[side ?? "both"])}>
      <RoleIcon role={role} className="h-[15px] w-[15px]" />
      {side && <span className="sr-only">{side}:</span>}
      <span className="first-letter:uppercase">{label}</span>
    </span>
  );
}
