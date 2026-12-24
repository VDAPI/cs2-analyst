"use client";

import { Fragment, useState } from "react";
import { ChevronDown, Link2 } from "lucide-react";
import { Button, InfoPopover, UserAvatar } from "@/components/ui";
import { ToggleRow } from "@/components/tools/segmented";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import type { TeamRoleName } from "@/lib/team/roster";
import { shareText, type SquadMatch, type SquadPlayer, type SquadStats, type Suggestion } from "@/lib/team/squad";
import { cn } from "@/lib/utils/cn";
import { IdentityPicker } from "./identity-picker";
import { FormBars, PartTitle, RatingBars, RoleBars, useRoleName } from "./player-form";

const ROLE: Record<TeamRoleName, MessageKey> = { OWNER: "teamSquad.owner", COACH: "teamSquad.coach", PLAYER: "teamSquad.player" };

/** One table on a wide screen; below that a row is the nick, the rating and what the player does. */
export const SQUAD_COLUMNS =
  "@[56rem]/studio:grid @[56rem]/studio:grid-cols-[minmax(0,1fr)_124px_48px_60px_48px_56px_116px_56px_68px_100px_20px] @[56rem]/studio:gap-x-3";

type StatKey = "rating" | "adr" | "kd" | "openings" | "clutches" | "trades";
interface Stat {
  key: StatKey;
  label: MessageKey | null;
  /** What the lime "best" compares; null = too little to compare. */
  value: (s: SquadStats) => number | null;
  text: (s: SquadStats) => string;
  sub?: (s: SquadStats) => React.ReactNode;
}

const SIDE_TEXT = { T: "text-[var(--t-gold)]", CT: "text-[var(--ct-blue)]" };
const ratio = (n: number, of: number) => (of >= 8 ? n / of : null);
/** "45%" with "17/38" under it; a small sample is only the fraction. */
const share = (key: StatKey, label: MessageKey, of: (s: SquadStats) => [number, number]): Stat => ({
  key,
  label,
  value: (s) => ratio(...of(s)),
  text: (s) => shareText(...of(s)) ?? "–",
  sub: (s) => (ratio(...of(s)) === null ? "" : of(s).join("/")),
});

export const SQUAD_STATS: Stat[] = [
  { key: "rating", label: null, value: (s) => s.rating, text: (s) => s.rating.toFixed(2) },
  { key: "adr", label: null, value: (s) => s.adr, text: (s) => s.adr.toFixed(1) },
  {
    key: "kd",
    label: null,
    value: (s) => s.kills / Math.max(1, s.deaths),
    text: (s) => (s.kills / Math.max(1, s.deaths)).toFixed(2),
    sub: (s) => `${s.kills}/${s.deaths}`,
  },
  {
    ...share("openings", "teamSquad.colOpenings", ({ openings: { T, CT } }) => [T.won + CT.won, T.played + CT.played]),
    // Per side, next to the roles: a role belongs to one side, the total to neither.
    sub: ({ openings }) => (
      <span className="grid whitespace-nowrap @[56rem]/studio:grid-cols-[minmax(0,1fr)_70px]">
        {(["T", "CT"] as const).map((side) => (
          <span key={side}>
            <span className={SIDE_TEXT[side]}>{side}</span> {openings[side].played > 0 ? `${openings[side].won}/${openings[side].played}` : "–"}
          </span>
        ))}
      </span>
    ),
  },
  share("clutches", "teamSquad.colClutches", (s) => [s.clutchWins, s.clutchAttempts]),
  share("trades", "teamSquad.colTrade", (s) => [s.tradedDeaths, s.tradeDeaths]),
];
const NAME: Partial<Record<StatKey, string>> = { rating: "Rating", adr: "ADR", kd: "K/D" };
export const statLabel = (s: Stat, t: ReturnType<typeof useT>) => (s.label ? t(s.label) : NAME[s.key]!);

/** The best value of each column among the regular players; none for a zero or between two players. */
export type Best = Partial<Record<StatKey, number>>;
export function bestOf(players: SquadPlayer[]): Best {
  const best: Best = {};
  for (const stat of SQUAD_STATS) {
    const values = players.flatMap((p) => (p.stats ? (stat.value(p.stats) ?? []) : []));
    const top = Math.max(...values);
    if (values.length > 2 && top > 0) best[stat.key] = top;
  }
  return best;
}

/** Nobody said who this member is in demos. A coach may well not play, so it is no gap there. */
const isUnknown = (p: SquadPlayer) => p.steamId === null && p.member?.role !== "COACH";

export interface RowActions {
  busy: boolean;
  /** Null when the viewer may not invite. */
  invite: ((who: { steamId: string; name: string }) => Promise<void>) | null;
  setIdentity: (p: SquadPlayer, steamId: string | null) => Promise<boolean>;
  setRole: (p: SquadPlayer, role: "COACH" | "PLAYER") => void;
  setSeat: (p: SquadPlayer, seat: boolean) => void;
  removeMember: (p: SquadPlayer) => void;
  removeExtra: (p: SquadPlayer) => void;
}

export interface RowProps {
  player: SquadPlayer;
  matches: SquadMatch[];
  best: Best | null;
  open: boolean;
  onToggle: () => void;
  /** Who the player may be in demos; null = the viewer may not decide it. */
  choices: Suggestion[] | null;
  /** The viewer owns the team. */
  isOwner: boolean;
  /** Owner or coach: the players without an account. */
  canManageRoster: boolean;
  /** Null when the team has no paid plan. */
  seat: { on: boolean; payer: boolean } | null;
  actions: RowActions;
}

export function SquadRow({ player: p, matches, best, open, onToggle, choices, isOwner, canManageRoster, seat, actions }: RowProps) {
  const t = useT();
  const name = p.member ? (p.name ?? p.inGameName ?? t("common.noName")) : (p.inGameName ?? p.steamId ?? "");
  const unknown = isUnknown(p);
  const inDemos =
    !p.member || (!p.steamId && !unknown)
      ? null
      : unknown
        ? t(p.member.isMe ? "teamSquad.unknownMe" : "teamSquad.unknownOther")
        : !p.inGameName
          ? t("teamSquad.notInDemos")
          : p.inGameName !== name
            ? t("teamSquad.playsAs", { name: p.inGameName })
            : null;
  const inviteButton = !p.member && actions.invite && p.steamId && (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      aria-label={t("teamSquad.inviteOne", { name })}
      className="relative z-10 pointer-coarse:h-11 max-md:min-h-9"
      onClick={() => void actions.invite?.({ steamId: p.steamId!, name })}
    >
      <Link2 className="h-4 w-4" aria-hidden />
      {t("teamSquad.invite")}
    </Button>
  );
  const teamRole = p.member ? t(ROLE[p.member.role]) : t("teamSquad.noAccount");

  return (
    <li className={cn("border-b border-[var(--border)] last:border-b-0", open && "bg-[var(--surface-2)]")}>
      <div className={cn("relative flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-[var(--surface-2)] sm:px-5", SQUAD_COLUMNS)}>
        <div className={cn("flex min-w-0 flex-1 items-center gap-3", !p.stats && "@[56rem]/studio:col-[1/10]")}>
          <UserAvatar name={name} image={p.image} size="sm" />
          <div className="min-w-0">
            <p className="flex min-w-0 items-baseline gap-2">
              <span className="truncate font-display text-base font-semibold">{name}</span>
              {p.member?.isMe && <span className="shrink-0 text-xs text-[var(--accent-hover)]">{t("teamSquad.you")}</span>}
            </p>
            {(!p.member || p.member.role !== "PLAYER") && <p className="truncate text-xs text-[var(--text-secondary)] @[56rem]/studio:hidden">{teamRole}</p>}
            {inDemos && <p className={cn("truncate text-[13px]", unknown ? "text-[var(--warning)]" : "text-[var(--text-secondary)]")}>{inDemos}</p>}
            <InGameRoles roles={p.roles} className="mt-0.5 flex gap-3 @[56rem]/studio:hidden" />
          </div>
        </div>
        {p.stats && (
          <>
            <InGameRoles roles={p.roles} className="hidden flex-col @[56rem]/studio:flex" />
            {SQUAD_STATS.map((s) => (
              <Fragment key={s.key}>
                <Value stat={s} stats={p.stats!} best={best} className="hidden text-right @[56rem]/studio:block" />
                {/* How many matches the numbers come from only when somebody missed some. */}
                {s.key === "rating" && (
                  <span className="hidden pl-1 @[56rem]/studio:block">
                    <FormBars form={p.form} />
                    {p.stats!.matches < matches.length && (
                      <span className="block font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{t("teamSquad.playedOf", { n: p.stats!.matches, of: matches.length })}</span>
                    )}
                  </span>
                )}
              </Fragment>
            ))}
          </>
        )}
        {p.stats && (
          <span className="shrink-0 text-right @[56rem]/studio:hidden">
            <span className="flex items-baseline justify-end gap-1.5 font-mono text-xs text-[var(--text-secondary)]">
              Rating <Value stat={SQUAD_STATS[0]} stats={p.stats} best={best} className="text-lg" />
            </span>
            <span className="block font-mono text-xs tabular-nums text-[var(--text-secondary)]">ADR {SQUAD_STATS[1].text(p.stats)}</span>
          </span>
        )}
        <div className="hidden min-w-0 pl-2 text-[13px] text-[var(--text-secondary)] @[56rem]/studio:block">
          {inviteButton || (
            <>
              <p>{teamRole}</p>
              {seat && <SeatMark on={seat.on} />}
            </>
          )}
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={t("teamSquad.more", { name })}
          className="shrink-0 text-[var(--text-secondary)] after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]"
        >
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      {unknown && choices && (
        <div className="px-3 pb-3 sm:px-5 sm:pl-16">
          <IdentityPicker choices={choices} busy={actions.busy} onPick={(id) => actions.setIdentity(p, id)} />
        </div>
      )}
      {open && (
        <div className="grid gap-x-8 gap-y-5 px-3 pb-4 pt-1 sm:px-5 @[56rem]/studio:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] @[56rem]/studio:pb-5 @[56rem]/studio:pt-2">
          {p.stats && (
            <>
              <dl className="grid grid-cols-[repeat(4,minmax(0,1fr))_auto] gap-1 text-center @[56rem]/studio:hidden">
                {SQUAD_STATS.slice(1).map((s) => (
                  <div key={s.key} className="min-w-0">
                    <dt className="truncate text-xs text-[var(--text-tertiary)]">{statLabel(s, t)}</dt>
                    <dd>
                      <Value stat={s} stats={p.stats!} best={best} className="block" />
                    </dd>
                  </div>
                ))}
              </dl>
              <RatingBars form={p.form} matches={matches} />
              {p.roles.T.length + p.roles.CT.length > 0 ? <RoleBars roles={p.roles} /> : <span className="hidden @[56rem]/studio:block" />}
            </>
          )}
          <Manage player={p} choices={choices} isOwner={isOwner} canManageRoster={canManageRoster} seat={seat} actions={actions} inviteButton={inviteButton} />
        </div>
      )}
    </li>
  );
}

function Value({ stat, stats, best, className }: { stat: Stat; stats: SquadStats; best: Best | null; className?: string }) {
  const top = best?.[stat.key];
  return (
    <span className={cn("font-mono tabular-nums", className)}>
      <span
        className={cn(
          "block text-[15px] font-semibold",
          className?.includes("text-lg") && "text-lg leading-tight",
          top !== undefined && stat.value(stats) === top && "text-[var(--accent-2)]",
        )}
      >
        {stat.text(stats)}
      </span>
      {stat.sub?.(stats) && <span className="block text-xs text-[var(--text-tertiary)]">{stat.sub(stats)}</span>}
    </span>
  );
}

function InGameRoles({ roles, className }: { roles: SquadPlayer["roles"]; className?: string }) {
  const name = useRoleName();
  if (roles.T.length + roles.CT.length === 0) return <span className={cn(className, "max-[56rem]:hidden")} />;
  return (
    <div className={cn("min-w-0 text-[13px] text-[var(--text-secondary)]", className)}>
      {(["T", "CT"] as const).map(
        (side) =>
          roles[side][0] && (
            <span key={side} className="flex min-w-0 items-baseline gap-1.5">
              <span
                className={cn("shrink-0 font-mono text-xs font-semibold @[56rem]/studio:w-4", SIDE_TEXT[side])}
              >
                {side}
              </span>
              {/* "Support" is what is left when nothing else fits: no conclusion, so it stays quiet. */}
              <span className={cn("truncate", roles[side][0].role === "support" ? "text-[var(--text-tertiary)]" : "text-[var(--text-primary)]")}>{name(roles[side][0])}</span>
              <span className="hidden shrink-0 font-mono text-xs tabular-nums text-[var(--text-tertiary)] @[56rem]/studio:inline">
                {roles[side][0].n}/{roles[side].reduce((n, r) => n + r.n, 0)}
              </span>
            </span>
          ),
      )}
    </div>
  );
}

function SeatMark({ on }: { on: boolean }) {
  const t = useT();
  return (
    <p className="flex items-center gap-1.5 text-xs">
      <span aria-hidden className={cn("h-2 w-2 rounded-full", on ? "bg-[var(--accent)]" : "border border-[var(--text-tertiary)]")} />
      {t(on ? "teamSquad.seatOn" : "teamSquad.seatOff")}
    </p>
  );
}

/** What can be changed about a player: the game account, the role in the team, the seat, removing them. */
function Manage({
  player: p,
  choices,
  isOwner,
  canManageRoster,
  seat,
  actions,
  inviteButton,
}: Pick<RowProps, "player" | "choices" | "isOwner" | "canManageRoster" | "seat" | "actions"> & { inviteButton: React.ReactNode }) {
  const t = useT();
  const danger = "h-9 self-start px-0 text-[var(--mistake)] hover:bg-transparent hover:underline pointer-coarse:h-11";
  if (!p.member) {
    return (
      <div className="flex min-w-0 flex-col items-start gap-2 text-sm">
        <PartTitle>{t("teamSquad.colAccount")}</PartTitle>
        <Account player={p} />
        <div className="@[56rem]/studio:hidden">{inviteButton}</div>
        {canManageRoster && (
          <Button type="button" variant="ghost" className={danger} disabled={actions.busy} onClick={() => actions.removeExtra(p)}>
            {t("teamSquad.removeExtra")}
          </Button>
        )}
      </div>
    );
  }
  const other = isOwner && !p.member.isMe;
  const unknown = isUnknown(p);
  return (
    <div className="flex min-w-0 flex-col items-stretch gap-2 text-sm">
      <PartTitle>{t("teamSquad.colAccount")}</PartTitle>
      {p.steamId ? (
        <Account player={p} choices={choices} actions={actions} />
      ) : (
        !unknown && (
          <p className="text-[var(--text-secondary)]">
            {choices ? t(p.member.isMe ? "teamSquad.unknownMe" : "teamSquad.unknownOther") : `${t("teamSquad.inDemos")} –`}
          </p>
        )
      )}
      {!p.steamId && !unknown && choices && <IdentityPicker choices={choices} busy={actions.busy} onPick={(id) => actions.setIdentity(p, id)} />}
      {other && (
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-1 text-[var(--text-secondary)]">
            {t("teamSquad.teamRole")}
            <InfoPopover label={t("teamSquad.teamRole")}>{t("teamSquad.rolesInfo")}</InfoPopover>
          </span>
          <div role="group" aria-label={t("teamSquad.teamRole")} className="flex shrink-0 rounded-md border border-[var(--border)] p-0.5">
            {(["PLAYER", "COACH"] as const).map((role) => (
              <button
                key={role}
                type="button"
                aria-pressed={p.member?.role === role}
                disabled={actions.busy}
                onClick={() => p.member?.role !== role && actions.setRole(p, role)}
                className="h-8 rounded px-3 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none aria-pressed:bg-[var(--accent)] aria-pressed:text-[var(--on-accent)] pointer-coarse:h-10"
              >
                {t(ROLE[role])}
              </button>
            ))}
          </div>
        </div>
      )}
      {seat &&
        (isOwner && !seat.payer ? (
          <ToggleRow label={t("teamSquad.seat")} checked={seat.on} onChange={(on) => actions.setSeat(p, on)} />
        ) : (
          <p className="flex items-center justify-between gap-3 text-[var(--text-secondary)]">
            {t("teamSquad.seat")}
            <span className="text-[var(--text-primary)]">{t(seat.payer ? "teamSquad.seatPayer" : seat.on ? "teamSquad.seatOn" : "teamSquad.seatOff")}</span>
          </p>
        ))}
      {other && (
        <Button type="button" variant="ghost" className={danger} disabled={actions.busy} onClick={() => actions.removeMember(p)}>
          {t("teamSquad.remove")}
        </Button>
      )}
    </div>
  );
}

/** The player in demos by nick; the number is behind (i), changing it one tap away. */
function Account({ player: p, choices, actions }: { player: SquadPlayer; choices?: Suggestion[] | null; actions?: RowActions }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  return (
    <div className="w-full">
      <div className="flex min-h-9 items-center gap-2">
        <span className="shrink-0 text-[var(--text-secondary)]">{t("teamSquad.inDemos")}</span>
        <span className="min-w-0 truncate font-medium">{p.inGameName ?? "–"}</span>
        <InfoPopover label="SteamID">
          <span className="font-mono">{p.steamId}</span>
          {p.member?.linkedSteam === "used" && <span className="mt-1 block text-[var(--text-secondary)]">{t("teamSquad.linked")}</span>}
        </InfoPopover>
        {choices && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={editing}
            className="ml-auto shrink-0 text-[var(--accent-hover)] pointer-coarse:h-11"
            onClick={() => setEditing(!editing)}
          >
            {t(editing ? "common.cancel" : "teamSquad.change")}
          </Button>
        )}
      </div>
      {editing && choices && actions && (
        <div className="pt-2">
          <IdentityPicker
            choices={choices}
            busy={actions.busy}
            onPick={async (id) => {
              if (await actions.setIdentity(p, id)) setEditing(false);
            }}
            onUseLinked={
              p.member?.linkedSteam === "hidden"
                ? async () => {
                    if (await actions.setIdentity(p, null)) setEditing(false);
                  }
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}
