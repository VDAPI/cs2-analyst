"use client";

/** Parts nobody sees until they tap for them: out of the first load, fetched once the round is on screen, so a tap never waits. */
import dynamic from "next/dynamic";

const notes = () => import("@/components/replay/notes/notes-list");
const links = () => import("./link-items");

export const NotesList = dynamic(() => notes().then((m) => m.NotesList), { ssr: false });
export const LinkItems = dynamic(() => links().then((m) => m.LinkItems), { ssr: false });
/** Off by default. */
export const WinProbStrip = dynamic(() => import("@/components/winprob/winprob-strip").then((m) => m.WinProbStrip), { ssr: false });

export function fetchOnDemandParts() {
  void Promise.all([notes(), links()]).catch(() => {}); // offline: the tap tries again
}
