/** Replay 2D: shapes shared by the player, the canvas scene, clips and live sessions. */
import type { SiteCentres } from "@/lib/analysis/sites";

/** CS2 server tick rate. */
export const TICK_RATE = 64;

export type Side = "CT" | "T";

export interface PlayerSnapshot {
  steamId: string;
  name: string;
  team: Side;
  x: number;
  y: number;
  z: number;
  yaw: number;
  health: number;
  isAlive: boolean;
  weapon: string;
  /** Length in seconds of the flash blinding them, kept until sight is back; absent when they see. */
  blind?: number;
}

export interface TickFrame {
  tick: number;
  players: PlayerSnapshot[];
}

export interface KillEvent {
  tick: number;
  /** Empty when the world killed them (fall, bomb). */
  attackerSteamId: string;
  attackerName: string;
  attackerX: number;
  attackerY: number;
  attackerZ: number;
  victimSteamId: string;
  victimName: string;
  victimX: number;
  victimY: number;
  victimZ: number;
  weapon: string;
  headshot: boolean;
}

export interface ReplayGrenadeEvent {
  id: string;
  /** Detonation. */
  tick: number;
  /** The moment it left the hand; null when unknown (older analyses). */
  throwTick: number | null;
  type: "SMOKE" | "FLASH" | "HE" | "MOLOTOV" | "INCENDIARY";
  landX: number;
  landY: number;
  landZ: number;
  throwX: number;
  throwY: number;
  throwZ: number;
  /** Milliseconds, smokes and fires. */
  duration: number | null;
  throwerSteamId: string;
  throwerName: string;
}

export interface ReplayBombEvent {
  tick: number;
  type: "PLANTED" | "DEFUSED" | "EXPLODED";
  x: number;
  y: number;
  z: number;
  site: string | null;
}

export interface RoundData {
  frames: TickFrame[];
  kills: KillEvent[];
  grenadeEvents: ReplayGrenadeEvent[];
  bombEvents: ReplayBombEvent[];
  startTick: number;
  endTick: number;
  /** End of freeze time, from the whole round even when `frames` hold a short window. */
  freezeEnd?: number;
  /** Centres of the bombsites. */
  sites?: SiteCentres;
}

/** One round of the match as the replay page passes it to the client. */
export interface ReplayRoundInfo {
  number: number;
  winner: Side;
  winReason: string;
  ctScore: number;
  tScore: number;
}

/** Who is watching, resolved on the server (src/lib/replay/viewer-context.ts). */
export interface ReplayViewer {
  userId: string;
  /** The viewer's in-game account when they played in this match. */
  steamId: string | null;
  /** The team this match belongs to, when the viewer is in it. */
  team: { id: string; name: string; role: "OWNER" | "COACH" | "PLAYER" } | null;
  /** Players of "our" side: the team, or the viewer's (else the uploader's) five. Empty for a foreign match. */
  ownSteamIds: string[];
  /** Uploaded the demo. */
  isUploader: boolean;
}
