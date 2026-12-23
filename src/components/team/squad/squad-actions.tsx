"use client";

import { Link2 } from "lucide-react";
import { Button } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { SquadSeats } from "@/lib/team/squad";
import { cn } from "@/lib/utils/cn";
import { SquadMenu } from "./squad-menu";
import { useInvite } from "./use-invite";

/** Top right of the roster: the team's seats, the invite link, "⋯". */
export function SquadActions({
  inviteCode,
  seats,
  short,
  ...menu
}: Omit<React.ComponentProps<typeof SquadMenu>, "invite"> & {
  /** Null when the viewer may not invite. */
  inviteCode: string | null;
  seats: SquadSeats | null;
  /** Fewer than five players: inviting is what this screen is for. Later the link waits in "⋯"; a player without an account has their own. */
  short: boolean;
}) {
  const t = useT();
  const { invite, fallback } = useInvite(inviteCode, menu.team.name);
  const used = seats?.seatedUserIds.length ?? 0;
  const full = seats !== null && used >= seats.seats;
  return (
    <>
      {seats && (
        <span className={cn("mr-1 flex items-center gap-2 text-sm", full ? "text-[var(--warning)]" : "text-[var(--text-secondary)]")}>
          {t("teamSquad.seats")}
          <span className="font-mono font-semibold tabular-nums">
            {used}/{seats.seats}
          </span>
        </span>
      )}
      {invite && short && (
        <Button type="button" variant="cta" className="h-9 px-3.5 pointer-coarse:h-11" onClick={() => void invite()}>
          <Link2 className="h-4 w-4" aria-hidden />
          <span className="max-sm:hidden">{t("teamSquad.inviteLink")}</span>
          <span className="sm:hidden">{t("teamSquad.invite")}</span>
        </Button>
      )}
      <SquadMenu {...menu} invite={short ? null : invite} />
      {fallback}
    </>
  );
}
