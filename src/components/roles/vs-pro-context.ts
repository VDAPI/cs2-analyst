import type { TFunction } from "@/lib/i18n/translate";
import type { NormSide, Situation } from "@/lib/norms/norms";
import type { RoleSample } from "@/lib/roles/persist";
import { MIN_VS_MATCHES, vsRow, type MatchProfile, type Medians, type VsNorm, type VsRow } from "@/lib/roles/vs-pro";
import type { VsMode } from "./play-filters";

type NormLookup = (metric: string, situation: Situation) => VsNorm | null;

/** What every tab of "Ty vs pro" compares: filters, the pools behind the norms, and the two sides. */
export interface VsContext {
  t: TFunction;
  map: string;
  side: NormSide;
  vs: VsMode;
  /** Too few metrics with enough samples for a headline number: differences are shown without a verdict. */
  thin: boolean;
  /** The norm behind the comparison, on the screen's map and side. */
  norm: NormLookup;
  /** The other norm column's (the rank against pros, pros against a rank). */
  otherNorm: NormLookup;
  /** The pools that name them. */
  refPool: string;
  otherPool: string;
  /** The comparison is measured on the chosen map, not on every map. */
  onMap: boolean;
  rankName: string;
  /** "Pro", "Premier 10–15k" or the player's name. */
  themShort: string;
  /** "Pro (entry)" where that is what the numbers are. */
  themName: string;
  you: Medians;
  yourMatches: number;
  /** Your side samples (T and CT apart), which carry the profiles. */
  yourSides: RoleSample[];
  /** One pro picked by name. */
  player: { name: string; matches: number; medians: Medians; sides: RoleSample[] } | null;
}

export const compareIn = (c: Omit<VsContext, "thin">, metric: string, situation: Situation = "all"): VsRow | null =>
  vsRow({ metric, situation }, c.you, c.norm(metric, situation), c.player?.medians ?? null);

/** The picked player has too few matches to be compared with. */
export const playerTooFew = (c: VsContext): boolean => c.player != null && c.player.matches < MIN_VS_MATCHES;

export const matchProfiles = (rows: RoleSample[]): MatchProfile[] =>
  rows.flatMap((r) => (r.profile ? [{ match: r.matchId, profile: r.profile }] : []));

/** Pro and one pro are lime, a rank is neutral. */
export const themTone = (c: VsContext): string => (c.vs === "rank" ? "text-[var(--text-secondary)]" : "text-[var(--accent-2)]");
