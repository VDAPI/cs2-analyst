"use client";

import { useState } from "react";
import Link from "next/link";
import { BookmarkPlus, Lock } from "lucide-react";
import { Button, buttonVariants, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { ScoutTeam } from "@/lib/scouting/analysis";

/** Opens the rival's sheet when the team already has these opponents, else saves them as one (owner or coach only). */
export function SaveRival({ them, teams, saved }: { them: ScoutTeam; teams: { id: string; name: string }[]; saved: { teamId: string; id: string } | null }) {
  const t = useT();
  const toast = useToast();
  const [teamId, setTeamId] = useState(teams[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [href, setHref] = useState<string | null>(saved && `/team/${saved.teamId}/rivals/${saved.id}`);
  /** The free team whose rival limit is full. */
  const [fullTeam, setFullTeam] = useState<string | null>(null);
  const steamIds = them.players.map((p) => p.steamId).filter((s): s is string => s !== null);
  if (!href && (teams.length === 0 || steamIds.length === 0)) return null;

  async function save() {
    setBusy(true);
    try {
      const res = await fetch(`/api/teams/${teamId}/rivals`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: them.name.slice(0, 40), steamIds }),
      });
      const data = (await res.json().catch(() => null)) as { id?: string; upgrade?: boolean } | null;
      if (res.ok && data?.id) setHref(`/team/${teamId}/rivals/${data.id}`);
      else if (res.status === 409 && data?.upgrade) setFullTeam(teamId);
      else toast({ title: t(res.status === 409 ? "scouting.saveLimit" : "scouting.saveFailed"), variant: "error" });
    } catch {
      toast({ title: t("scouting.offline"), variant: "error" });
    } finally {
      setBusy(false);
    }
  }

  if (href) {
    return (
      <Link href={href} className={buttonVariants({ variant: "secondary", size: "sm" })}>
        {t("scouting.openRival")}
      </Link>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {teams.length > 1 && (
        <select
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          aria-label={t("scouting.saveTo")}
          className="h-8 max-w-40 rounded-lg border border-[var(--border)] bg-[var(--surface-3)] px-2 text-xs text-[var(--text-secondary)] max-md:h-11"
        >
          {teams.map((team) => (
            <option key={team.id} value={team.id}>
              {team.name}
            </option>
          ))}
        </select>
      )}
      {fullTeam === teamId ? (
        <Link href="/pricing" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Lock className="h-3.5 w-3.5" aria-hidden /> {t("scouting.saveUpgrade")}
        </Link>
      ) : (
        <Button variant="secondary" size="sm" onClick={() => void save()} disabled={busy}>
          <BookmarkPlus className="h-3.5 w-3.5" aria-hidden /> {t("scouting.saveRival")}
        </Button>
      )}
    </div>
  );
}
