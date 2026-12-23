/** Replay 2D copy, one file per area. */
import { replayPlayerPl } from "./player.pl";
import { replayTimelinePl } from "./timeline.pl";
import { replayDrawPl } from "./draw.pl";
import { replayClipsPl } from "./clips.pl";
import { replayMomentsPl } from "./moments.pl";
import { replayLivePl } from "./live.pl";

export const replay2dPl = {
  player: replayPlayerPl,
  timeline: replayTimelinePl,
  draw: replayDrawPl,
  clips: replayClipsPl,
  moments: replayMomentsPl,
  live: replayLivePl,
} as const;
