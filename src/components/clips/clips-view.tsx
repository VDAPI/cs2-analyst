"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { RadarConfig } from "@/lib/canvas/radar";
import { highlightClipShare, highlightTitle } from "@/lib/clips/clip";
import type { ClipHighlight, ClipMatch } from "@/lib/clips/load";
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

/** The picked play in the address, `clipKey`: a reload and the way back from the replay open it again. */
const PLAY_PARAM = "play";

interface Picked {
  match: ClipMatch;
  highlight: ClipHighlight;
}

function findPlay(matches: ClipMatch[], key: string | null): Picked | null {
  if (!key) return null;
  for (const match of matches) {
    const highlight = match.highlights.find((h) => clipKey(match, h) === key);
    if (highlight) return { match, highlight };
  }
  return null;
}

/** One player and the list of highlights beside it (under it on a phone). `matches` all have highlights; `only`: the one the page is narrowed to. */
export function ClipsView({ matches, maps, only }: { matches: ClipMatch[]; maps: Record<string, RadarConfig | null>; only: boolean }) {
  const t = useT();
  // From the address, not from the page's props: those are as old as the first visit when one comes back.
  const address = useSearchParams();
  const asked = address.get(PLAY_PARAM);
  const [named] = useState(() => findPlay(matches, asked));
  const [picked, setPicked] = useState<Picked>(named ?? { match: matches[0], highlight: matches[0].highlights[0] });
  const pick = (match: ClipMatch, highlight: ClipHighlight) => {
    setPicked({ match, highlight });
    const q = new URLSearchParams(window.location.search);
    q.set(PLAY_PARAM, clipKey(match, highlight));
    window.history.replaceState(null, "", `?${q}`);
  };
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
        <ClipList matches={matches} selected={clipKey(match, highlight)} reveal={named?.match.id ?? null} only={only} onSelect={pick} />
      </div>
    </div>
  );
}
