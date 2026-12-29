"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { FindingView } from "@/lib/findings/view";
import type { RadarConfig } from "@/lib/canvas/radar";
import { buildRoundState, roundGuns, roundPlayers, type GunLine, type RoundPlayer, type RoundState } from "@/lib/replay/round-state";
import { TICK_RATE, type ReplayRoundInfo, type ReplayViewer, type Side } from "@/lib/replay/types";
import { createSideResolver } from "@/lib/utils/sideSplit";
import { useReplayPlayer } from "@/stores/replay-player";
import type { ReplayPlaylist } from "./playlist-bar";
import type { RoundBuys } from "./round-economy";

/** Seconds shown before a moment when jumping to it. */
export const LEAD_S = 2;

export interface ReplayMatch {
  matchId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  rounds: ReplayRoundInfo[];
  /** What each side bought; rounds without trustworthy amounts are missing. */
  buys: RoundBuys;
  /** `team` = the side they finished the match on. */
  players: { steamId: string; name: string; team: Side }[];
  /** Final score of the players who finished on CT / on T. */
  scoreCT: number;
  scoreT: number;
  viewer: ReplayViewer;
  playlist: ReplayPlaylist | null;
}

interface ReplayScreen extends ReplayMatch {
  /** Match score, our side first when we know which one is ours. */
  score: string;
  /** Rounds won before the current one, by the side each team plays now. */
  roundScore: Record<Side, number>;
  /** The side our players are on in the current round, null for a foreign match. */
  ownSide: Side | null;
  /** Did our players win this round? Null for a foreign match. */
  ownWon: (round: ReplayRoundInfo) => boolean | null;
  /** The loaded round; null while the first one loads. */
  state: RoundState | null;
  /** Everyone in the round, by SteamID, numbered as on the map. */
  roster: Map<string, RoundPlayer>;
  /** Guns by SteamID, for a player holding something else. */
  guns: Map<string, GunLine>;
  roundFindings: FindingView[];
  chance: boolean;
  setChance: (on: boolean) => void;
  /** Phone: the tab under the map. */
  phoneTab: string;
  setPhoneTab: (tab: string) => void;
  goToRound: (round: number) => void;
  /** Next (+1) or previous (-1) round of the match. */
  stepRound: (dir: 1 | -1) => void;
  goToFinding: (f: FindingView) => void;
}

const Context = createContext<ReplayScreen | null>(null);

export function useReplayScreen(): ReplayScreen {
  const c = useContext(Context);
  if (!c) throw new Error("useReplayScreen outside <ReplayScreenProvider>");
  return c;
}

/** Match facts, the loaded round's state and the jumps shared by every panel. */
export function ReplayScreenProvider({ match, children }: { match: ReplayMatch; children: ReactNode }) {
  const { matchId, rounds, players, scoreCT, scoreT, viewer } = match;
  const [chance, setChance] = useState(false);
  const [phoneTab, setPhoneTab] = useState("players");
  const round = useReplayPlayer((s) => s.round);
  const roundNumber = useReplayPlayer((s) => s.roundNumber);
  const findings = useReplayPlayer((s) => s.findings);

  const roundFindings = useMemo(() => findings.filter((f) => f.roundNumber === round?.number), [findings, round?.number]);
  const state = useMemo(
    () => (round ? buildRoundState(round, roundFindings, viewer.ownSteamIds) : null),
    [round, roundFindings, viewer.ownSteamIds]
  );
  const guns = useMemo(() => (round ? roundGuns(round) : new Map<string, GunLine>()), [round]);
  const sideOf = useMemo(() => createSideResolver(rounds), [rounds]);

  const roster = useMemo(() => {
    const inRound = round ? roundPlayers(round.frames) : [];
    if (inRound.length > 0) return new Map(inRound.map((p) => [p.steamId, p]));
    // No frames: the match's line-up, on the sides of this round.
    const count: Record<Side, number> = { CT: 0, T: 0 };
    return new Map(
      players.map((p): [string, RoundPlayer] => {
        const side = sideOf(p.team, roundNumber);
        return [p.steamId, { steamId: p.steamId, name: p.name, side, slot: ++count[side] }];
      })
    );
  }, [round, players, sideOf, roundNumber]);

  const ownFinal = players.find((p) => viewer.ownSteamIds.includes(p.steamId))?.team ?? null;
  const before = [...rounds].reverse().find((r) => r.number < roundNumber);
  const ctIsA = sideOf("CT", roundNumber) === "CT";
  const roundScore = {
    CT: (ctIsA ? before?.ctScore : before?.tScore) ?? 0,
    T: (ctIsA ? before?.tScore : before?.ctScore) ?? 0,
  };

  const goToRound = useCallback(
    (n: number) => {
      const { loadRound, playing } = useReplayPlayer.getState();
      void loadRound(matchId, n, { play: playing });
    },
    [matchId]
  );
  const stepRound = useCallback(
    (dir: 1 | -1) => {
      const i = rounds.findIndex((r) => r.number === useReplayPlayer.getState().roundNumber);
      const next = rounds[i + dir];
      if (i >= 0 && next) goToRound(next.number);
    },
    [rounds, goToRound]
  );
  const goToFinding = useCallback(
    (f: FindingView) => {
      const s = useReplayPlayer.getState();
      s.setActiveFinding(f.id);
      // The list follows the selected player: change it only when somebody else is picked already.
      if (s.selected && s.selected !== f.steamId) s.setSelected(f.steamId);
      void s.loadRound(matchId, f.roundNumber, { at: f.tick - LEAD_S * TICK_RATE });
    },
    [matchId]
  );

  const value: ReplayScreen = {
    ...match,
    score: ownFinal === "T" ? `${scoreT}:${scoreCT}` : `${scoreCT}:${scoreT}`,
    roundScore,
    ownSide: ownFinal ? sideOf(ownFinal, roundNumber) : null,
    ownWon: (r) => (ownFinal ? sideOf(ownFinal, r.number) === r.winner : null),
    state,
    roster,
    guns,
    roundFindings,
    chance,
    setChance,
    phoneTab,
    setPhoneTab,
    goToRound,
    stepRound,
    goToFinding,
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
