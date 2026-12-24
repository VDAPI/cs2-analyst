/**
 * Whose tactic a board is and who plays it. A rival's round comes with their
 * nicks; `castBoard` puts our five into the same jobs, numbers unchanged, and
 * the board remembers whose job each one took.
 *
 * Pure module, covered by `npm run test:team`; board-cast-load.ts reads the DB.
 */
import type { Role } from "@/lib/roles/roles";
import type { BoardData, BoardItem, BoardPlayer, BoardSide, BoardStep } from "./board";

/** What somebody usually does on a side; support says nothing about a player, so it is left out. */
export interface CastRole {
  role: Exclude<Role, "support">;
  /** Anchor only: the site held most. */
  site: "A" | "B" | null;
}
export interface CastPlayer {
  name: string;
  role: CastRole | null;
}
export interface BoardCast {
  /** Who plays the tactic when nobody says otherwise. */
  five: CastPlayer[];
  bench: CastPlayer[];
  /** Roles of the players of the round the board comes from, by nick. */
  slots: Record<string, CastRole>;
}

const MAX_LABEL = 16;
export const boardNick = (name: string) => name.trim().slice(0, MAX_LABEL);

/** The players of one side over the whole tactic, also those who are gone in later steps, in the order of their numbers. */
export function castSlots(steps: BoardStep[], side: BoardSide): BoardPlayer[] {
  const out = new Map<string, BoardPlayer>();
  for (const { items } of steps) for (const i of items) if (i.kind === "player" && i.side === side && !out.has(i.id)) out.set(i.id, i);
  return [...out.values()];
}

/** Most of a five under nicks of the rival: older boards don't say whose they are. */
const MOST = 3;
/** Is it the rival who plays this tactic, or we? */
export function isTheirs(data: BoardData, side: BoardSide | null, rivalNicks: Iterable<string>): boolean {
  if (data.theirs != null) return data.theirs;
  if (!side) return false;
  const nicks = new Set([...rivalNicks].map(boardNick));
  return castSlots(data.steps, side).filter((p) => nicks.has(p.label)).length >= MOST;
}

const sameJob = (a: CastRole | null | undefined, b: CastRole | null | undefined, exact: boolean) => !!a && !!b && a.role === b.role && (!exact || a.site === b.site);

/** Our five in the jobs of the board: whoever does the same thing first, the rest in order. A player already on the board keeps his job. */
export function firstCast(slots: BoardPlayer[], { five, slots: roles }: Pick<BoardCast, "five" | "slots">): Map<string, string> {
  const out = new Map<string, string>();
  const free = five.filter((p) => !slots.some((s) => s.label === boardNick(p.name)));
  const open = () => slots.filter((s) => !out.has(s.id) && !five.some((p) => boardNick(p.name) === s.label));
  const take = (slot: BoardPlayer, at: number) => at >= 0 && out.set(slot.id, boardNick(free.splice(at, 1)[0].name));
  for (const exact of [true, false]) for (const s of open()) take(s, free.findIndex((p) => sameJob(p.role, roles[s.label], exact)));
  for (const s of open()) take(s, free.length > 0 ? 0 : -1);
  return out;
}

/** New nicks for some of the players. Whose job it was at first is kept, so it can be said and taken back. */
export function castBoard(data: BoardData, names: Map<string, string>): BoardData {
  const was = { ...data.was };
  const relabel = (i: BoardItem): BoardItem => {
    const name = i.kind === "player" ? names.get(i.id) : undefined;
    if (i.kind !== "player" || !name || name === i.label) return i;
    // "3" is a number, not somebody's nick.
    if (!(i.id in was) && i.label.length > 2) was[i.id] = i.label;
    return { ...i, label: name };
  };
  const steps = data.steps.map((s) => ({ ...s, items: s.items.map(relabel) }));
  return { ...data, steps, theirs: false, ...(Object.keys(was).length > 0 ? { was } : {}) };
}

/** Two players change jobs. */
export function swapCast(data: BoardData, a: string, b: string): BoardData {
  const label = (id: string) => data.steps.flatMap((s) => s.items).find((i): i is BoardPlayer => i.kind === "player" && i.id === id)?.label;
  const [x, y] = [label(a), label(b)];
  return x && y && a !== b ? castBoard(data, new Map([[a, y], [b, x]])) : data;
}

/** Back to the nicks of the round it was made from; they say again whose tactic it is. */
export function uncast(data: BoardData): BoardData {
  const { was, ...rest } = data;
  if (!was) return data;
  delete rest.theirs;
  return { ...rest, steps: data.steps.map((s) => ({ ...s, items: s.items.map((i) => (i.kind === "player" && was[i.id] ? { ...i, label: was[i.id] } : i)) })) };
}

/**
 * The name of a tactic without what is written next to it anyway: the rival
 * and the round. Older boards had both in the name ("Exec B · 9z · R6").
 */
export function boardTitle(name: string, { rival, round }: { rival?: string | null; round?: number | null }): string {
  const parts = name.split(" · ");
  const kept = parts.filter((p, i) => i === 0 || !((rival && p === rival) || (round != null && p === `R${round}`)));
  return kept.join(" · ");
}
