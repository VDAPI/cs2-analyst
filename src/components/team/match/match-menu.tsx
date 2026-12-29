"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import * as Menu from "@radix-ui/react-dropdown-menu";
import { Download, FolderInput, LayoutDashboard, MapPin, MoreHorizontal, Printer } from "lucide-react";
import { useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { RoundViewData } from "@/lib/team/match-view";
import { getMapConfig } from "@/lib/utils/maps";

/** A team the round can become a tactic of; `played` = the analysed lineup is that team. */
export interface BoardTeam {
  id: string;
  name: string;
  played: boolean;
}

export interface MatchFiling {
  uploadId: string;
  kind: "PLAYER" | "TEAM";
  folderId: string | null;
  folders: Array<{ id: string; path: string }>;
}

const ITEM =
  "flex min-h-9 cursor-pointer select-none items-center gap-2.5 rounded-md px-2.5 text-sm text-[var(--text-secondary)] outline-none data-[highlighted]:bg-[var(--surface-3)] data-[highlighted]:text-[var(--text-primary)] pointer-coarse:min-h-11";

/** "⋯": everything used once in a while (files, tactic board, position names, folders). */
export function MatchMenu({
  matchId,
  map,
  side,
  round,
  teams,
  filing,
}: {
  matchId: string;
  map: string;
  side: "CT" | "T";
  round: RoundViewData | undefined;
  /** The viewer's teams, each with its own tactic boards. */
  teams: BoardTeam[];
  /** The viewer's own upload; null when a teammate added the demo. */
  filing: MatchFiling | null;
}) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();

  const toBoard = async ({ id: teamId, played }: BoardTeam) => {
    if (!round) return;
    toast({ title: t("teamMatch.toBoardBusy") });
    const res = await fetch(`/api/teams/${teamId}/boards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(played ? { fromRound: { matchId, round: round.round } } : await stillBoard(round)),
    }).catch(() => null);
    if (!res?.ok) {
      toast({ title: t(res?.status === 409 ? "teamMatch.toBoardFull" : "teamMatch.toBoardError"), variant: "error" });
      return;
    }
    const { id } = (await res.json()) as { id: string };
    router.push(`/team/${teamId}/boards/${id}`);
  };

  /** The other team's round: the server builds a tactic step by step only from the team's own play. */
  const stillBoard = async (r: RoundViewData) => {
    // The board schema (zod) is only worth loading when somebody makes a board.
    const { boardFromRound } = await import("@/lib/team/board");
    const name = t("teamMatch.boardName", { nr: r.round, name: r.name }).trim();
    return { name: name.slice(0, 60), map, side: r.side, data: boardFromRound(getMapConfig(map) ?? null, r.side, r.spots, r.nades, { setup: name, utility: "" }) };
  };

  const file = async (body: { kind?: "PLAYER" | "TEAM"; folderId?: string | null }) => {
    const res = await fetch(`/api/uploads/${filing!.uploadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    if (res?.ok) router.refresh();
    else toast({ title: t("teamMatch.moveError"), variant: "error" });
  };

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        aria-label={t("teamMatch.more")}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-md border border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none data-[state=open]:border-[var(--accent)] pointer-coarse:h-11 pointer-coarse:w-11"
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] w-64 overflow-y-auto rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] p-1 shadow-[var(--shadow-md)]"
        >
          {round && round.spots.length > 0 &&
            teams.map((team) => (
              <Menu.Item key={team.id} className={ITEM} onSelect={() => void toBoard(team)}>
                <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden />
                <span className="truncate">{t("teamMatch.toBoard", { team: team.name })}</span>
              </Menu.Item>
            ))}
          <Menu.Item asChild>
            <a className={ITEM} href={`/api/matches/${matchId}/team-breakdown?side=${side}`}>
              <Download className="h-4 w-4 shrink-0" aria-hidden />
              {t("teamMatch.csv")}
            </a>
          </Menu.Item>
          <Menu.Item asChild>
            <Link className={ITEM} href={`/matches/${matchId}/team/print?side=${side}`}>
              <Printer className="h-4 w-4 shrink-0" aria-hidden />
              {t("teamMatch.print")}
            </Link>
          </Menu.Item>
          <Menu.Item asChild>
            <Link className={ITEM} href={`/callouts?map=${map}`}>
              <MapPin className="h-4 w-4 shrink-0" aria-hidden />
              {t("teamMatch.spots")}
            </Link>
          </Menu.Item>
          {filing && (
            <>
              <Menu.Separator className="my-1 h-px bg-[var(--border)]" />
              {filing.kind === "TEAM" && filing.folders.length > 0 && (
                <Menu.RadioGroup value={filing.folderId ?? ""} onValueChange={(v) => void file({ folderId: v || null })}>
                  <Menu.Label className="px-2.5 pb-1 pt-1.5 text-xs text-[var(--text-tertiary)]">{t("teamMatch.folder")}</Menu.Label>
                  {[{ id: "", path: t("teamMatch.noFolder") }, ...filing.folders].map((f) => (
                    <Menu.RadioItem key={f.id} value={f.id} className={`${ITEM} data-[state=checked]:text-[var(--accent-hover)]`}>
                      <span className="truncate">{f.path}</span>
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>
              )}
              <Menu.Item className={ITEM} onSelect={() => void file({ kind: filing.kind === "TEAM" ? "PLAYER" : "TEAM" })}>
                <FolderInput className="h-4 w-4 shrink-0" aria-hidden />
                {t(filing.kind === "TEAM" ? "teamMatch.toMyMatches" : "teamMatch.toTeamDemos")}
              </Menu.Item>
            </>
          )}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
