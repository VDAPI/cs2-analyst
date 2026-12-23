/**
 * What a team may use, from its paid plan (Team subscription of its owner).
 * Pure limits first, then the loaders the API routes and pages call.
 *
 * Going over a limit never deletes or hides what is already there: a team
 * whose plan ended keeps reading its rivals and boards, it only can't add
 * more until it is back under the limit.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { MAX_BOARDS, MAX_RIVALS, TEAM_MATCH_LIMIT } from "@/lib/team/roster";
import { TEAM_SEATS } from "./prices";
import { seatedUserIds, teamPayer, type SeatMember } from "./state";

type Db = PrismaClient | Prisma.TransactionClient;

export interface TeamLimits {
  /** Newest team matches the team screens read. */
  matches: number;
  rivals: number;
  boards: number;
}

export const FREE_TEAM_LIMITS: TeamLimits = { matches: 3, rivals: 1, boards: 3 };
export const PAID_TEAM_LIMITS: TeamLimits = { matches: TEAM_MATCH_LIMIT, rivals: MAX_RIVALS, boards: MAX_BOARDS };

export interface TeamAccess {
  /** True when a Team subscription covers the team. */
  paid: boolean;
  limits: TeamLimits;
  /** The account that pays, null on a free team. */
  payerId: string | null;
  /** Seats in the plan (0 on a free team) and who has one. */
  seats: number;
  seatedUserIds: string[];
}

export function teamAccess(members: SeatMember[]): TeamAccess {
  const payer = teamPayer(members);
  return {
    paid: payer != null,
    limits: payer ? PAID_TEAM_LIMITS : FREE_TEAM_LIMITS,
    payerId: payer?.userId ?? null,
    seats: payer ? TEAM_SEATS : 0,
    seatedUserIds: [...seatedUserIds(members)],
  };
}

/** The TeamMember columns the seat rules need. */
export const SEAT_MEMBER_SELECT = {
  userId: true,
  role: true,
  joinedAt: true,
  seat: true,
  user: { select: { plan: true } },
} satisfies Prisma.TeamMemberSelect;

type SeatMemberRow = Prisma.TeamMemberGetPayload<{ select: typeof SEAT_MEMBER_SELECT }>;

export function toSeatMember({ user, ...member }: SeatMemberRow): SeatMember {
  return { ...member, plan: user.plan };
}

export async function loadTeamAccess(db: Db, teamId: string): Promise<TeamAccess> {
  const rows = await db.teamMember.findMany({ where: { teamId }, select: SEAT_MEMBER_SELECT });
  return teamAccess(rows.map(toSeatMember));
}

export type SeatChange = { ok: true } | { ok: false; reason: "no_plan" | "payer" | "full" };

/**
 * Gives a member a seat or takes it away. The first change writes down who
 * is seated now, so taking one seat never passes it on by itself. Call it
 * under withTeamLock.
 */
export async function setTeamSeat(db: Db, teamId: string, userId: string, seat: boolean): Promise<SeatChange> {
  const access = await loadTeamAccess(db, teamId);
  if (!access.paid) return { ok: false, reason: "no_plan" };
  if (access.payerId === userId) return { ok: false, reason: "payer" };
  const seated = access.seatedUserIds.filter((id) => id !== userId);
  if (seat && seated.length >= access.seats) return { ok: false, reason: "full" };
  const next = seat ? [...seated, userId] : seated;
  await db.teamMember.updateMany({ where: { teamId, userId: { in: next } }, data: { seat: true } });
  await db.teamMember.updateMany({ where: { teamId, userId: { notIn: next } }, data: { seat: false } });
  return { ok: true };
}
