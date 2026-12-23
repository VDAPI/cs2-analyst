import type { Pt } from "@/lib/canvas/zone-mask";
import type { ZoneProposal } from "@/lib/team/zone-proposals";
import type { Zone } from "@/lib/team/zones";
import type { CalloutPlace } from "./callout-types";

export interface ZoneFields {
  name: string;
  ctSpot: string;
  laneA: string;
  laneB: string;
}

export type DraftTarget =
  | { kind: "new" }
  | { kind: "zone"; zone: Zone }
  | { kind: "place"; place: CalloutPlace }
  | { kind: "proposal"; proposal: ZoneProposal };

/** The zone being painted on /callouts. Nothing here is stored until "Zapisz". */
export interface ZoneDraft {
  target: DraftTarget;
  /** Floor of the zone; a new zone gets it from the first brush stroke. */
  level: string;
  /** World units; [] = nothing painted yet. */
  points: Pt[];
  startPoints: Pt[];
  fields: ZoneFields;
  startFields: ZoneFields;
  past: Pt[][];
  future: Pt[][];
}

const pick = (f: ZoneFields): ZoneFields => ({ name: f.name, ctSpot: f.ctSpot, laneA: f.laneA, laneB: f.laneB });

export function newDraft(target: DraftTarget, level: string, points: Pt[] = []): ZoneDraft {
  const fields =
    target.kind === "zone"
      ? pick(target.zone)
      : target.kind === "proposal"
        ? pick(target.proposal)
        : target.kind === "place"
          ? { name: target.place.short, ctSpot: target.place.ctSpot, laneA: target.place.laneA, laneB: target.place.laneB }
          : { name: "", ctSpot: "", laneA: "", laneB: "" };
  return { target, level, points, startPoints: points, fields, startFields: fields, past: [], future: [] };
}

const samePoints = (a: Pt[], b: Pt[]) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);

export const shapeChanged = (d: ZoneDraft) => !samePoints(d.points, d.startPoints);
export const fieldsChanged = (d: ZoneDraft) => (Object.keys(d.fields) as Array<keyof ZoneFields>).some((k) => d.fields[k].trim() !== d.startFields[k]);
export const isDirty = (d: ZoneDraft | null) => !!d && (shapeChanged(d) || fieldsChanged(d));

/** One finished stroke or corner move. */
export function withShape(d: ZoneDraft, points: Pt[], level = d.level): ZoneDraft {
  return samePoints(points, d.points) ? d : { ...d, points, level, past: [...d.past, d.points], future: [] };
}

export function undo(d: ZoneDraft): ZoneDraft {
  const points = d.past[d.past.length - 1];
  return points ? { ...d, points, past: d.past.slice(0, -1), future: [d.points, ...d.future] } : d;
}

export function redo(d: ZoneDraft): ZoneDraft {
  const [points, ...future] = d.future;
  return points ? { ...d, points, past: [...d.past, d.points], future } : d;
}
