/** Replay 2D copy, one file per area. */
import { replayPlayerEn } from "./player.en";
import { replayTimelineEn } from "./timeline.en";
import { replayDrawEn } from "./draw.en";
import { replayClipsEn } from "./clips.en";
import { replayMomentsEn } from "./moments.en";
import { replayLiveEn } from "./live.en";

export const replay2dEn = {
  player: replayPlayerEn,
  timeline: replayTimelineEn,
  draw: replayDrawEn,
  clips: replayClipsEn,
  moments: replayMomentsEn,
  live: replayLiveEn,
};
