"use client";

import { useRouter } from "next/navigation";
import { ChevronsUpDown } from "lucide-react";
import { useT } from "@/lib/i18n/client";

const NEW_TEAM = "+";

/** The other teams of someone who is in several, on top of the overview. */
export function TeamSwitch({ teams, current }: { teams: Array<{ id: string; name: string }>; current: string }) {
  const t = useT();
  const router = useRouter();
  return (
    <span className="relative inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text-secondary)] transition-colors focus-within:shadow-[0_0_0_3px_var(--accent-glow)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] pointer-coarse:h-11">
      {t("teamOverview.switchTeam")}
      <ChevronsUpDown className="h-4 w-4" aria-hidden />
      <select
        value={current}
        onChange={(e) => router.push(e.target.value === NEW_TEAM ? "/team?all=1" : `/team/${e.target.value}`)}
        aria-label={t("teamOverview.switchTeam")}
        className="absolute inset-0 cursor-pointer appearance-none bg-[var(--surface-2)] text-sm text-[var(--text-primary)] opacity-0"
      >
        {teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
        <option value={NEW_TEAM}>{t("teamOverview.newTeam")}…</option>
      </select>
    </span>
  );
}
