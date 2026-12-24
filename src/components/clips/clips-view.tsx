"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RadarConfig } from "@/lib/canvas/radar";
import { highlightClipShare, highlightTitle } from "@/lib/clips/clip";
import type { ClipMatch } from "@/lib/clips/load";
import { useT } from "@/lib/i18n/client";
import { momentReplayPath } from "@/lib/sharing/share";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";
import { ClipList, clipKey } from "./clip-list";
import { ClipPlayer } from "./clip-player";
import type { PlayableClip } from "./use-clip-scene";

/** Height of the strip under the top bar (top bar + strip), px: past it the big player is out of sight. */
const MINI_BOTTOM = 56 + 188;

/** True while the element is scrolled away under the top bar, on phones. */
function useScrolledPast<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.bottom < MINI_BOTTOM + 20), {
      rootMargin: `-${MINI_BOTTOM}px 0px 0px 0px`,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, past] as const;
}

/** One player and the list of highlights beside it (under it on a phone). `matches` all have highlights. */
export function ClipsView({ matches, maps }: { matches: ClipMatch[]; maps: Record<string, RadarConfig | null> }) {
  const t = useT();
  const [picked, setPicked] = useState({ match: matches[0], highlight: matches[0].highlights[0] });
  const [place, past] = useScrolledPast<HTMLDivElement>();
  const [height, setHeight] = useState<number>();
  /** Another play would end the file being recorded. */
  const [recording, setRecording] = useState(false);

  const { match, highlight } = picked;
  const clip = useMemo<PlayableClip>(() => {
    const mapName = mapDisplayName(match.map);
    return {
      matchId: match.id,
      mapName,
      mapConfig: maps[match.map] ?? null,
      round: highlight.round,
      title: highlightTitle(t, highlight),
      subtitle: `${highlight.names.join(", ")} · ${mapName} · R${highlight.round}`,
      steamId: highlight.steamId,
      clip: highlightClipShare(highlight),
    };
  }, [match, highlight, maps, t]);

  // The strip leaves the flow; its place stays, so the list doesn't jump.
  useEffect(() => {
    const el = place.current;
    if (!el || past) return;
    const ro = new ResizeObserver(() => setHeight(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, [place, past]);

  return (
    <div className="grid grow max-md:content-start md:grid-cols-[minmax(0,min(760px,calc(100dvh-184px)))_minmax(320px,1fr)]">
      <div ref={place} style={past ? { height } : undefined} className="min-w-0 border-b border-[var(--border)] md:!h-auto md:border-b-0 md:border-r">
        <div className={cn("md:sticky md:top-0", past && "max-md:fixed max-md:inset-x-0 max-md:top-[var(--topbar-height)] max-md:z-30")}>
          <ClipPlayer
            clip={clip}
            flat
            mini={past}
            onRecording={setRecording}
            replayHref={momentReplayPath(match.id, { round: highlight.round, tick: highlight.from, player: highlight.steamId })}
          />
        </div>
      </div>
      <div inert={recording} className={cn("min-w-0 transition-opacity", recording && "opacity-40")}>
        <ClipList matches={matches} selected={clipKey(match, highlight)} onSelect={(m, h) => setPicked({ match: m, highlight: h })} />
      </div>
    </div>
  );
}
