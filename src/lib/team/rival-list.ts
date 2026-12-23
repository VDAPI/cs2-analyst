/**
 * The team's rivals as the list shows them: demos per map, the newest demo,
 * our last match against them. Counted live from the members' libraries with
 * one match query for every rival (`rivalRows` is pure and tested).
 */
import type { PrismaClient } from "@prisma/client";
import { uniqueDemos, type TeamContext } from "./load";
import { rivalSideInMatch, teamSideInMatch, type FinalSide } from "./roster";
import type { DemoHead } from "./rival-demos";

/** Matches scanned for all rivals together, newest first. */
const SCAN_LIMIT = 2000;

export interface RivalSource {
  id: string;
  name: string;
  steamIds: string[];
  folderId: string | null;
  /** Demos of this rival still on their way. */
  busy: number;
}

export interface RivalRow {
  id: string;
  name: string;
  folderId: string | null;
  players: string[];
  maps: Array<{ map: string; demos: number }>;
  demos: number;
  lastDemo: string | null;
  /** Our last match against them, our score first. */
  lastMeeting: { date: string; us: number; them: number } | null;
  busy: number;
}

/** `matches` newest first and one per demo. Rivals with something new come first. */
export function rivalRows(rivals: RivalSource[], matches: DemoHead[], ourRoster: string[]): RivalRow[] {
  const rows = rivals.map(({ steamIds, ...r }): RivalRow => {
    const ids = new Set(steamIds);
    const names = new Map<string, string>();
    const maps = new Map<string, number>();
    let lastDemo: string | null = null;
    let lastMeeting: RivalRow["lastMeeting"] = null;
    for (const m of matches) {
      if (ids.size === 0) break;
      const side = rivalSideInMatch(m.players, steamIds);
      if (!side) continue;
      lastDemo ??= m.date.toISOString();
      maps.set(m.map, (maps.get(m.map) ?? 0) + 1);
      for (const p of m.players) if (ids.has(p.steamId) && !names.has(p.steamId)) names.set(p.steamId, p.name);
      const ours: FinalSide | null = lastMeeting ? null : teamSideInMatch(m.players, ourRoster);
      if (ours && ours !== side) {
        const [us, them]: number[] = ours === "CT" ? [m.scoreCT, m.scoreT] : [m.scoreT, m.scoreCT];
        lastMeeting = { date: m.date.toISOString(), us, them };
      }
    }
    return {
      ...r,
      players: steamIds.flatMap((id) => names.get(id) ?? []),
      maps: [...maps].map(([map, demos]) => ({ map, demos })).sort((a, b) => b.demos - a.demos || a.map.localeCompare(b.map)),
      demos: [...maps.values()].reduce((a, b) => a + b, 0),
      lastDemo,
      lastMeeting,
    };
  });
  return rows.sort(
    (a, b) => Number(b.busy > 0) - Number(a.busy > 0) || (b.lastDemo ?? "").localeCompare(a.lastDemo ?? "") || a.name.localeCompare(b.name)
  );
}

export interface RivalList {
  rows: RivalRow[];
  groups: Array<{ id: string; name: string }>;
  /** Rivals whose demos still need watching (in flight, failed, lineup unknown). */
  active: string[];
}

export async function loadRivalList(prisma: PrismaClient, ctx: TeamContext): Promise<RivalList> {
  const recently = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [rivals, groups] = await Promise.all([
    prisma.teamRival.findMany({
      where: { teamId: ctx.team.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        steamIds: true,
        folderId: true,
        uploads: { where: { deletedAt: null }, select: { status: true, updatedAt: true } },
      },
    }),
    prisma.teamFolder.findMany({ where: { teamId: ctx.team.id }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const steamIds = [...new Set(rivals.flatMap((r) => r.steamIds))];
  const matches =
    steamIds.length === 0
      ? []
      : await prisma.match.findMany({
          where: {
            upload: { userId: { in: ctx.memberUserIds }, deletedAt: null, pro: false, status: "COMPLETED" },
            players: { some: { steamId: { in: steamIds } } },
          },
          orderBy: { date: "desc" },
          take: SCAN_LIMIT,
          select: {
            id: true,
            map: true,
            date: true,
            totalTicks: true,
            scoreCT: true,
            scoreT: true,
            players: { select: { steamId: true, name: true, team: true } },
          },
        });

  const inFlight = (status: string) => status !== "COMPLETED" && status !== "FAILED";
  const active = rivals.filter(
    (r) =>
      (r.steamIds.length === 0 && r.uploads.length > 0) ||
      r.uploads.some((u) => inFlight(u.status) || (u.status === "FAILED" && u.updatedAt > recently))
  );
  // Without players it is not a rival yet, only demos in the queue.
  const listed = rivals.filter((r) => r.steamIds.length > 0 || r.uploads.length === 0);
  return {
    rows: rivalRows(
      listed.map((r) => ({ id: r.id, name: r.name, steamIds: r.steamIds, folderId: r.folderId, busy: r.uploads.filter((u) => inFlight(u.status)).length })),
      uniqueDemos(matches),
      ctx.roster
    ),
    groups,
    active: active.map((r) => r.id),
  };
}
