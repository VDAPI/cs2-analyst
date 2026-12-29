"use client";

import dynamic from "next/dynamic";
import { useLive } from "./live-provider";
import { NotesBridge } from "./notes-bridge";

/** Loaded once this tab is in a session. */
const LiveStage = dynamic(() => import("./live-stage").then((m) => m.LiveStage), { ssr: false });

/** What a live session puts over the map. */
export function LiveBanner() {
  const live = useLive();
  if (!live) return null;
  return (
    <>
      <NotesBridge controller={live.controller} />
      {live.view.role !== "none" && <LiveStage />}
    </>
  );
}
