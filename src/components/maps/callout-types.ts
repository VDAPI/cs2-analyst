export interface CalloutCell {
  /** Cell centre, world units. */
  x: number;
  y: number;
  place: string;
  count: number;
  /** Floor the samples come from ("" = the map has one). */
  level: string;
}

export interface CalloutPlace {
  raw: string;
  human: string;
  short: string;
  ctSpot: string;
  /** T lane into A / B ("" = none). */
  laneA: string;
  laneB: string;
  /** An admin corrected this callout. */
  edited: boolean;
}

export type CalloutSide = "CT" | "T";

/** Does a name say anything about CT positions or T lanes? */
export const hasRole = (p: { ctSpot: string; laneA: string; laneB: string }) => !!(p.ctSpot || p.laneA || p.laneB);

/** What is under the pointer or picked: a drawn zone, a game callout, or a proposal. */
export type CalloutPick = { kind: "zone"; id: string } | { kind: "place"; raw: string } | { kind: "proposal"; id: number } | null;

/** Id of a suggestion among the zones of the previewed map. */
export const proposalZoneId = (id: number) => `proposal:${id}`;

export const samePick = (a: CalloutPick, b: CalloutPick) => JSON.stringify(a) === JSON.stringify(b);
