"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { InfoPopover, useToast } from "@/components/ui";
import { Panel, PanelGroup } from "@/components/studio";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/translate";
import { lineupJobs, squadFact, squadGroups, type PlayerMistake, type Squad, type SquadPlayer, type SquadSeats } from "@/lib/team/squad";
import { cn } from "@/lib/utils/cn";
import { AddPlayer } from "./add-player";
import { DialogActions, SquadDialog } from "./squad-dialog";
import { SQUAD_COLUMNS, SQUAD_STATS, SquadRow, bestOf, statLabel, type Best, type RowActions } from "./squad-row";
import { useInvite } from "./use-invite";
import { FactLine, SideJobsLine } from "./side-jobs";
import { useTeamCall } from "./use-team-call";

/** The roster: who plays, who is on the bench, what is still unknown, and adding somebody. */
export function SquadScreen({
  team,
  squad,
  seats,
  mistakes,
  extras,
  inviteCode,
  isOwner,
  canManageRoster,
  short,
  together,
  tradeSeconds,
}: {
  team: { id: string; name: string };
  squad: Squad;
  /** Seats of the paid plan; null on a team without one. */
  seats: SquadSeats | null;
  /** Each player's costliest mistakes; arrives after the screen. */
  mistakes: Promise<Record<string, PlayerMistake[]>>;
  /** `Team.extraSteamIds`: players without an account. */
  extras: string[];
  inviteCode: string | null;
  isOwner: boolean;
  canManageRoster: boolean;
  /** Fewer than five players: adding somebody is open. */
  short: boolean;
  /** Roster players that make a match the team's. */
  together: number;
  /** How fast a teammate has to kill the killer for a death to count as traded. */
  tradeSeconds: number;
}) {
  const t = useT();
  const locale = useLocale();
  const toast = useToast();
  const { call, busy } = useTeamCall(team.id);
  const { invite, fallback } = useInvite(inviteCode, team.name);
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState<SquadPlayer | null>(null);
  const { unknown, lineup, bench, coaches } = squadGroups(squad.players);
  const best = bestOf(lineup);
  const jobs = lineupJobs(lineup);
  const fact = squadFact(lineup);
  const about = fact && lineup.find((p) => p.key === fact.player);
  const nameOf = (p: SquadPlayer) => p.name ?? p.inGameName ?? t("common.noName");

  const saveExtras = (ids: string[]) => call("", "PATCH", { extraSteamIds: ids });
  const patch = (p: SquadPlayer, body: Record<string, unknown>) => call(`/members/${p.member?.id}`, "PATCH", body);
  const actions: RowActions = {
    busy,
    invite,
    setIdentity: async (p, steamId) => {
      const ok = await patch(p, { steamId });
      if (ok) toast({ title: t("common.saved"), variant: "success" });
      return ok;
    },
    setRole: (p, role) => void patch(p, { role }),
    setSeat: (p, seat) => void patch(p, { seat }),
    removeMember: setRemoving,
    removeExtra: (p) => void saveExtras(extras.filter((id) => id !== p.steamId)),
  };

  const rows = (players: SquadPlayer[], bestHere: Best | null = null) => (
    <ul>
      {players.map((p) => (
        <SquadRow
          key={p.key}
          player={p}
          matches={squad.matches}
          mistakes={mistakes}
          best={bestHere}
          open={open === p.key}
          onToggle={() => setOpen(open === p.key ? null : p.key)}
          choices={!p.member ? null : p.member.isMe ? squad.me : isOwner ? squad.others : null}
          isOwner={isOwner}
          canManageRoster={canManageRoster}
          seat={seats && p.member && { on: seats.seatedUserIds.includes(p.member.userId), payer: seats.payerId === p.member.userId }}
          actions={actions}
        />
      ))}
    </ul>
  );
  const heading = (text: string) => (
    <h3 className="border-y border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[13px] font-semibold text-[var(--text-secondary)] sm:px-5">{text}</h3>
  );
  const n = squad.matches.length;

  return (
    <PanelGroup panels={short ? ["sklad.gracze", "sklad.dodaj"] : ["sklad.gracze"]}>
      <div>
        <Panel
          id="sklad.gracze"
          className={short ? undefined : "border-b-0"}
          title={t("teamSquad.players")}
          summary={squad.players.length}
          actions={
            n > 0 && (
              <span className="ml-auto flex min-w-0 items-center gap-2 text-[13px] text-[var(--text-secondary)]">
                <span className="truncate">{t(`teamSquad.lastMatches.${pluralForm(locale, n)}`, { n })}</span>
                <InfoPopover label={t("teamSquad.howLabel")}>{t("teamSquad.how", { n: together, s: tradeSeconds })}</InfoPopover>
              </span>
            )
          }
        >
          {n === 0 && (
            <p className="border-b border-[var(--border)] px-3 py-3 text-sm text-[var(--text-secondary)] sm:px-5">
              {t("teamSquad.noMatches")}{" "}
              <Link href="/upload" className="font-medium text-[var(--accent-hover)] hover:underline">
                {t("teamSquad.uploadDemo")}
              </Link>
            </p>
          )}
          {jobs.length > 0 && <SideJobsLine jobs={jobs} />}
          {fact && about && <FactLine fact={fact} name={about.inGameName ?? nameOf(about)} moments={about.missed[fact.key]} />}
          {unknown.length > 0 && rows(unknown)}
          {n > 0 && (
            <div
              aria-hidden
              className={cn(
                "hidden items-end border-b border-[var(--border)] px-5 py-2 text-xs text-[var(--text-tertiary)]",
                unknown.length > 0 && "border-t",
                SQUAD_COLUMNS,
              )}
            >
              <span>{t("teamSquad.colPlayer")}</span>
              <span>{t("teamSquad.colRole")}</span>
              {SQUAD_STATS.map((s) => (
                <Fragment key={s.key}>
                  <span className="text-right">{statLabel(s, t)}</span>
                  {s.key === "rating" && <span className="pl-1">{t("teamSquad.colForm")}</span>}
                </Fragment>
              ))}
              <span className="pl-2">{t("teamSquad.colAccount")}</span>
            </div>
          )}
          {rows(lineup, best)}
          {bench.length > 0 && (
            <>
              {heading(t("teamSquad.bench"))}
              {rows(bench)}
            </>
          )}
          {coaches.length > 0 && (
            <>
              {heading(t("teamSquad.coaches"))}
              {rows(coaches)}
            </>
          )}
        </Panel>
        {canManageRoster && (
          <AddPlayer peers={squad.peers} extras={extras} roster={squad.players.flatMap((p) => p.steamId ?? [])} busy={busy} open={short} onSave={saveExtras} />
        )}
      </div>
      {removing && (
        <SquadDialog title={t("teamSquad.removeTitle", { name: nameOf(removing) })} onClose={() => setRemoving(null)}>
          <p>{t("teamSquad.removeBody")}</p>
          <DialogActions
            danger
            action={t("teamSquad.remove")}
            disabled={busy}
            onCancel={() => setRemoving(null)}
            onAction={async () => {
              if (await call(`/members/${removing.member?.id}`, "DELETE")) setRemoving(null);
            }}
          />
        </SquadDialog>
      )}
      {fallback}
    </PanelGroup>
  );
}
