"use client";

/** Live session of a match: what the replay screen puts on the page. */
export { LiveProvider, type LiveProviderProps } from "./live-provider";
export { LiveControl } from "./live-control";
export { LiveBanner } from "./live-banner";

/**
 * Whether a leader has taken the controls away: never. A viewer's controls
 * stay live, touching one means "I watch alone" (LiveController.touched).
 */
export function useLiveFollowing(): boolean {
  return false;
}
