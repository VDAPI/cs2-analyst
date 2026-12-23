"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Brush } from "lucide-react";
import { isSimple, maskToPolygon, MAX_CORNERS, type Pt, withoutWhiskers } from "@/lib/canvas/zone-mask";
import { regionMask, type Regions } from "@/lib/canvas/zone-regions";
import type { RadarConfig } from "@/lib/canvas/radar";
import { makePlane, worldToZoneCanvas, zoneCanvasToWorld, type FloorMode } from "@/lib/canvas/zone-radar";
import { placeKey } from "@/lib/team/map-lanes";
import type { ProposalSplit, ZoneProposal } from "@/lib/team/zone-proposals";
import { insidePolygon, sameFloor, zoneArea, type Zone, type ZoneError } from "@/lib/team/zones";
import { useT } from "@/lib/i18n/client";
import { Badge, Button, InfoPopover, useToast } from "@/components/ui";
import { Panel, Studio, StudioColumns, StudioHeader, usePanel } from "@/components/studio";
import { Segmented, ToolSelect } from "@/components/tools/segmented";
import { cn } from "@/lib/utils/cn";
import { useRadarImage } from "./use-canvas";
import { CalloutCanvas, type CalloutCanvasHandle, type CalloutNotice, type CalloutTool } from "./callout-canvas";
import { fieldsChanged, isDirty, newDraft, redo, shapeChanged, undo, withShape, type DraftTarget, type ZoneDraft } from "./callout-draft";
import { CalloutEditor, CalloutToolbar, type CalloutOptions } from "./callout-editor";
import { CalloutConfirm, type CalloutQuestion } from "./callout-confirm";
import { AcceptedBar, CALLOUT_PANELS, HiddenZones, PickPanel, PlaceList, ProposalsPanel, type Accepted } from "./callout-panel";
import { calloutRows, namesWithoutField } from "./callout-rows";
import { groundedOwners, makeFloors, makeGameLayer, makeScene, ownerPath, polygonPath, polygonSpot, SIZE, spotsOf, zoneRegions, type GameLayer, type Lit, type Scene } from "./callout-scene";
import { hasRole, proposalZoneId, type CalloutCell, type CalloutPick, type CalloutPlace, type CalloutSide } from "./callout-types";
import { useLeaveGuard } from "./callout-leave-guard";

interface Props {
  map: string;
  maps: Array<{ name: string; label: string }>;
  config: RadarConfig;
  floorMode: FloorMode;
  /** The floor shown when the map switches between two, else "". */
  level: string;
  lowerBelow?: number;
  cellSize: number;
  cells: CalloutCell[];
  places: CalloutPlace[];
  zones: Zone[];
  /** Admins change the shared positions, a team's owner and coach the team's. */
  editable: boolean;
  /** The user's teams; `teamId` = whose version is shown (none = the shared one). */
  teams: Array<{ id: string; name: string }>;
  teamId?: string;
  /** Shared zones the team removed, to bring back. */
  hiddenZones: Zone[];
  proposals: ProposalSplit;
  /** Known CT positions and lanes, offered in the form. */
  options: CalloutOptions;
}

/** What the zones API answers, whichever request it was. */
interface Reply {
  created?: number;
  ids?: string[];
  at?: string;
  removed?: number;
  kept?: number;
}

/** Frame width from which `StudioColumns` puts the columns side by side. */
const TWO_COLUMNS = 960;

/**
 * /callouts: the map of position names and the zone editor. Admins paint zones
 * for everyone; with a team chosen its owner or coach paints the team's own
 * version. Everything is a draft until "Zapisz".
 */
export function CalloutMap(props: Props) {
  const { map, maps, config, floorMode, level, lowerBelow, cellSize, cells, places, zones, editable, teams, teamId, hiddenZones, proposals, options } = props;
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const canvas = useRef<CalloutCanvasHandle>(null);
  /** The map with its tools, and the frame both columns are in. */
  const workspace = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const toMap = (smooth: boolean) => {
    if ((frame.current?.clientWidth ?? 0) < TWO_COLUMNS) workspace.current?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  };
  const mapPanel = usePanel(CALLOUT_PANELS.map);
  const pickPanel = usePanel(CALLOUT_PANELS.pick);
  const proposalsPanel = usePanel(CALLOUT_PANELS.proposals);
  const listPanel = usePanel(CALLOUT_PANELS.list);

  const [side, setSide] = useState<CalloutSide>("CT");
  const [selected, setSelected] = useState<CalloutPick>(null);
  // A map where nobody drew a zone yet starts with the suggestions.
  const [showProposals, setShowProposals] = useState(zones.length === 0);
  const [draft, setDraft] = useState<ZoneDraft | null>(null);
  const [tool, setTool] = useState<CalloutTool>("brush");
  const [brush, setBrush] = useState(16);
  const [walls, setWalls] = useState(true);
  const [corner, setCorner] = useState<number | null>(null);
  const [notice, setNotice] = useState<CalloutNotice>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = saving || refreshing;
  const dirty = isDirty(draft);
  const [question, setQuestion] = useState<CalloutQuestion | null>(null);
  const guard = useLeaveGuard(dirty, (run) => setQuestion({ text: t("calloutMap.unsaved"), yes: t("calloutMap.discard"), no: t("calloutMap.stay"), run }));
  /** The last "accept", as long as it can be taken back. */
  const [accepted, setAccepted] = useState<Accepted | null>(null);

  // ─── What the map shows ─────────────────────────────────
  const radar = useRadarImage(config.radarImage);
  /** Don't wait forever for the picture: without it the map still works, just without walls. */
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), 2500);
    return () => clearTimeout(id);
  }, []);
  const plane = useMemo(() => makePlane(worldToZoneCanvas(config), zoneCanvasToWorld(config), floorMode, level, lowerBelow), [config, floorMode, level, lowerBelow]);
  const ready = radar !== null || waited;
  const floors = useMemo(() => makeFloors(radar, plane), [radar, plane]);
  const [layer, setLayer] = useState<GameLayer | null>(null);
  useEffect(() => {
    if (ready) setLayer(makeGameLayer(cells, places, cellSize, plane, floors));
  }, [ready, cells, places, cellSize, plane, floors]);

  const offered = useMemo(() => proposals.ready.filter((p) => floorMode !== "switch" || sameFloor(p.level, level)), [proposals, floorMode, level]);
  const previewing = showProposals && !draft;
  const editedZone = draft?.target.kind === "zone" ? draft.target.zone.id : null;
  const draftFields = draft?.fields;
  const draftPoints = draft?.points;
  const draftLevel = draft?.level;
  const [scene, setScene] = useState<Scene | null>(null);
  useEffect(() => {
    if (!layer) return;
    const shape = draftFields && draftPoints ? { ...draftFields, points: draftPoints, level: draftLevel } : null;
    // With the suggestions on, the map shows what the analysis would say after accepting them.
    const extra = previewing ? offered.map((p): Zone => ({ ...p, id: proposalZoneId(p.id) })) : [];
    setScene(makeScene(layer, places, [...zones.filter((z) => z.id !== editedZone), ...extra], plane, side, shape));
    // The name typed so far is drawn by the canvas; only the grouping changes the areas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, places, zones, plane, side, previewing, offered, editedZone, draftPoints, draftLevel, draftFields?.ctSpot, draftFields?.laneA, draftFields?.laneB]);

  /** Suggestions on the map: the ones to accept, and a refused one while it is picked. */
  const refusedId = selected?.kind === "proposal" ? selected.id : null;
  const layerProposals = useMemo(() => {
    if (!showProposals || draft) return [];
    const refused = proposals.skipped.filter((s) => s.proposal.id === refusedId).map((s) => ({ proposal: s.proposal, ready: false }));
    return [...refused, ...offered.map((proposal) => ({ proposal, ready: true }))];
  }, [showProposals, draft, proposals, refusedId, offered]);
  const sided = [...places, ...zones, ...(draft ? [draft.fields] : showProposals ? offered : [])].some(hasRole);

  /** The game's names as the analysis reads them now: without the drawn zones on top. */
  const current = useMemo((): Regions | null => layer && zoneRegions(layer, zones.map((z, i) => ({ ...z, id: places.length + i })), plane), [layer, zones, places, plane]);
  /** Game names that still have ground of their own; the zones took the rest whole. */
  const named = useMemo(() => {
    const grounded = current && groundedOwners(current);
    return grounded ? places.filter((_, i) => grounded.has(i)) : places;
  }, [current, places]);
  const rows = useMemo(() => calloutRows(zones, named), [zones, named]);
  const fieldless = useMemo(() => (editable && current ? namesWithoutField(rows, places) : []), [editable, current, rows, places]);
  /** The first shape of a game callout in the editor: its biggest piece; empty for one without a field. */
  const placeShape = useCallback(
    (place: CalloutPlace) => {
      if (!current || !named.includes(place)) return [];
      const mask = regionMask(current, places.indexOf(place), SIZE);
      return (maskToPolygon(withoutWhiskers(mask, 5), [], 25) ?? maskToPolygon(mask))?.corners.map((c) => c.p) ?? [];
    },
    [current, named, places]
  );
  /** The ground "Popraw" or "Przyjmij" is about, and where its name goes; null for a name without ground. */
  const litOf = useMemo(() => {
    const cache = new Map<string, Lit | null>();
    const shapes = (z: Pick<Zone, "points" | "level">) => plane.floorsOf(z.level).map((f) => z.points.map((p) => plane.toCanvas(p, f)));
    /** The ground inside the walls that smaller zones leave to it; a shape that gets none is shown as drawn. */
    const ground = (regions: Regions | null, id: number, z: Pick<Zone, "points" | "level">): Pick<Lit, "paths" | "spots"> => {
      const spots = regions && layer ? spotsOf(regions, new Set([id])) : [];
      return spots.length > 0 ? { paths: [ownerPath(regions!, id, layer!.floor)], spots } : { paths: shapes(z).map(polygonPath), spots: shapes(z).map(polygonSpot) };
    };
    const zoneGround = (z: Zone) => ground(current, places.length + zones.indexOf(z), z);
    /** Other pieces of a name: they share its row in the list. */
    const restOf = (name: string, picked: Zone | CalloutPlace): Path2D[] => {
      const same = (n: string, item: Zone | CalloutPlace) => item !== picked && placeKey(n) === placeKey(name);
      return [
        ...zones.filter((z) => same(z.name, z)).flatMap((z) => zoneGround(z).paths),
        ...(current && layer ? named.filter((p) => same(p.short, p)).map((p) => ownerPath(current, places.indexOf(p), layer.floor)) : []),
      ];
    };
    const make = (pick: NonNullable<CalloutPick>): Lit | null => {
      if (pick.kind === "zone") {
        const zone = zones.find((z) => z.id === pick.id);
        if (!zone) return null;
        return { name: zone.name, ...zoneGround(zone), rest: restOf(zone.name, zone) };
      }
      if (pick.kind === "proposal") {
        const { ready, skipped } = proposals;
        const proposal = [...ready, ...skipped.map((s) => s.proposal)].find((p) => p.id === pick.id);
        if (!proposal) return null;
        // A suggestion is accepted by name, with every piece of it.
        const pieces = ready.includes(proposal) ? ready.filter((p) => placeKey(p.name) === placeKey(proposal.name)) : [proposal];
        const lit = pieces.map((p) => ground(scene?.regions ?? null, scene?.owners.findIndex((o) => o.kind === "zone" && o.zone.id === proposalZoneId(p.id)) ?? -1, p));
        return { name: proposal.name, paths: lit.flatMap((l) => l.paths), rest: [], spots: lit.flatMap((l) => l.spots) };
      }
      const place = named.find((p) => p.raw === pick.raw);
      if (!place || !current || !layer) return null;
      const id = places.indexOf(place);
      // A team gets a zone of its own in this shape; an admin renames every piece of the callout.
      return { name: place.short, paths: [teamId ? polygonPath(placeShape(place)) : ownerPath(current, id, layer.floor)], rest: restOf(place.short, place), spots: spotsOf(current, new Set([id])) };
    };
    return (pick: NonNullable<CalloutPick>) => {
      const key = JSON.stringify(pick);
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      const lit = make(pick);
      cache.set(key, lit);
      return lit;
    };
  }, [zones, places, named, proposals, plane, current, scene, layer, teamId, placeShape]);

  // ─── Editing ────────────────────────────────────────────
  const start = (target: DraftTarget) => guard(() => openDraft(target));
  const openDraft = (target: DraftTarget) => {
    let points: Pt[] = [];
    let floor = level;
    if (target.kind === "zone") {
      points = target.zone.points;
      floor = target.zone.level ?? "";
    } else if (target.kind === "proposal") {
      points = target.proposal.points;
      floor = target.proposal.level;
    } else if (target.kind === "place") {
      // The game's callout is a grid of samples: its outline becomes the first shape.
      const shape = placeShape(target.place);
      if (shape.length > 0) floor = plane.toWorld(shape[0]).level;
      points = shape.map((p): Pt => {
        const { point } = plane.toWorld(p);
        return [Math.round(point[0]), Math.round(point[1])];
      });
    }
    const next = newDraft(target, floor, points);
    // A suggestion named like an existing zone is its second piece: same CT position and lanes.
    const twin = target.kind === "proposal" ? zones.find((z) => placeKey(z.name) === placeKey(target.proposal.name)) : undefined;
    mapPanel.show();
    setDraft(twin ? { ...next, fields: { ...next.fields, ctSpot: twin.ctSpot, laneA: twin.laneA, laneB: twin.laneB } } : next);
    setTool("brush");
    setCorner(null);
    setNotice(null);
    setError("");
    setSelected(null);
  };
  const targetKey = draft && JSON.stringify([draft.target.kind, draft.target.kind === "zone" ? draft.target.zone.id : draft.target.kind === "place" ? draft.target.place.raw : draft.target.kind === "proposal" ? draft.target.proposal.id : ""]);
  // Entering the editor: map on top of the screen, the zone large enough to work on.
  const startPoints = draft?.startPoints;
  useEffect(() => {
    if (!targetKey) {
      canvas.current?.fit();
      return;
    }
    const id = requestAnimationFrame(() => {
      toMap(false);
      requestAnimationFrame(() => (startPoints && startPoints.length >= 3 ? canvas.current?.focus(startPoints, draftLevel ?? "") : canvas.current?.fit()));
    });
    return () => cancelAnimationFrame(id);
    // Only when another zone is opened, not on every stroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);

  const close = () => {
    setDraft(null);
    setNotice(null);
    setError("");
    setCorner(null);
  };
  const step = useCallback((move: (d: ZoneDraft) => ZoneDraft) => {
    setDraft((d) => d && move(d));
    setCorner(null);
    setNotice(null);
  }, []);
  const deleteCorner = useCallback(() => {
    if (!draft || corner === null || draft.points.length <= 3) return;
    const points = draft.points.filter((_, i) => i !== corner);
    if (!isSimple(points)) return setNotice("crossed");
    setDraft(withShape(draft, points));
    setCorner(null);
  }, [draft, corner]);

  const editing = draft !== null;
  useEffect(() => {
    if (!editing) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el instanceof HTMLInputElement && el.type !== "range";
      if (typing || el instanceof HTMLSelectElement || el.closest('[role="alertdialog"]')) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y")) step(key === "y" || e.shiftKey ? redo : undo);
      else if (e.key === "Delete" || e.key === "Backspace") deleteCorner();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, step, deleteCorner]);

  // ─── Saving ─────────────────────────────────────────────
  const base = teamId ? `/api/teams/${teamId}/zones` : "/api/admin/zones";
  /** One request; null = done, else what went wrong. */
  const send = async (url: string, method: string, body?: unknown): Promise<{ error: string | null; data: Reply }> => {
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      const data = (await res.json().catch(() => ({}))) as Reply & { code?: ZoneError; max?: number };
      if (res.ok) return { error: null, data };
      if (data.code === "corners") return { error: t("calloutMap.errorCorners", { max: MAX_CORNERS }), data };
      if (data.code === "name") return { error: t("calloutMap.errorName"), data };
      if (data.code === "limit") return { error: t("calloutMap.errorLimit", { max: data.max ?? 100 }), data };
      if (res.status === 401 || res.status === 403) return { error: t("calloutMap.errorForbidden"), data };
      if (res.status === 404) return { error: t("calloutMap.errorGone"), data };
      if (res.status === 429) return { error: t("calloutMap.errorTooMany"), data };
      return { error: t("calloutMap.errorSave"), data };
    } catch {
      return { error: t("calloutMap.errorSave"), data: {} };
    }
  };
  /** Run a change, then show the page with it (the draft stays until the new data is here). */
  const apply = async (run: () => Promise<{ error: string | null; data: Reply }>, done: (data: Reply) => string | null, after?: (data: Reply) => void) => {
    setSaving(true);
    setError("");
    const { error: failed, data } = await run();
    setSaving(false);
    if (failed) {
      if (draft) setError(failed);
      else toast({ title: failed, variant: "error" });
      return;
    }
    const title = done(data);
    if (title) toast({ title, variant: "success" });
    startRefresh(() => {
      router.refresh();
      close();
      setSelected(null);
      after?.(data);
    });
  };

  const save = () => {
    if (!draft) return;
    const { target, fields, points } = draft;
    const body = { name: fields.name.trim(), ctSpot: fields.ctSpot.trim(), laneA: fields.laneA.trim(), laneB: fields.laneB.trim() };
    if (!body.name) return setError(t("calloutMap.errorName"));
    const renameOnly = target.kind === "place" && !teamId && !shapeChanged(draft);
    if (!renameOnly && points.length < 3) return setError(t("calloutMap.errorShape"));
    // A name without a field of its own, neither painted nor changed: there is nothing to save yet.
    if (renameOnly && points.length === 0 && !dirty) return setError(t("calloutMap.errorShape"));
    if ((target.kind === "zone" || renameOnly) && !dirty) return close();
    const saved = () => t("calloutMap.saved", { name: body.name });
    if (renameOnly) return apply(() => send("/api/admin/callouts", "PUT", { map, place: target.place.raw, ...body }), saved);
    if (target.kind === "zone" && (!teamId || target.zone.team))
      // Only what changed is sent: renaming a zone never touches its shape.
      return apply(() => send(`${base}/${target.zone.id}`, "PATCH", { ...(fieldsChanged(draft) && body), ...(shapeChanged(draft) && { points }) }), saved);
    return apply(() => send(base, "POST", { map, level: draft.level, points, ...body, ...(target.kind === "zone" && { replacesZoneId: target.zone.id }) }), saved);
  };

  const removal = (() => {
    if (!draft) return null;
    const { target } = draft;
    if (target.kind === "place" && !teamId && target.place.edited)
      return {
        label: t("calloutMap.reset"),
        run: () => apply(() => send("/api/admin/callouts", "PUT", { map, place: target.place.raw, name: null, ctSpot: null, laneA: null, laneB: null }), () => t("calloutMap.saved", { name: target.place.human })),
      };
    if (target.kind !== "zone") return null;
    const { zone } = target;
    // Deleting a team's version of a shared zone brings the shared one back.
    const restores = !!zone.replacesZoneId;
    /** A shared zone seen by a team: hidden there, never deleted. */
    const hides = !!teamId && !zone.team;
    return {
      label: t(restores ? "calloutMap.toShared" : hides ? "calloutMap.hide" : "calloutMap.remove"),
      run: () => {
        const run = () =>
          apply(
            () =>
              hides
                ? send(base, "POST", { map, name: zone.name, ctSpot: zone.ctSpot, laneA: zone.laneA, laneB: zone.laneB, points: zone.points, level: zone.level ?? "", replacesZoneId: zone.id, hidden: true })
                : send(`${base}/${zone.id}`, "DELETE"),
            () => t(restores ? "calloutMap.restored" : hides ? "calloutMap.hiddenDone" : "calloutMap.removed", { name: zone.name })
          );
        // Hiding has its way back in the list; the other two lose the drawn shape for good.
        if (hides) return run();
        setQuestion({
          text: t(restores ? "calloutMap.toSharedConfirm" : teamId ? "calloutMap.removeConfirm" : "calloutMap.removeSharedConfirm", { name: zone.name }),
          yes: t(restores ? "calloutMap.toShared" : "calloutMap.remove"),
          no: t("calloutMap.cancel"),
          run,
        });
      },
    };
  })();

  const choose = (pick: CalloutPick) => {
    setSelected(pick);
    if (pick) pickPanel.show();
  };
  /** Picked from a list: on a phone the map is above it. */
  const show = (pick: CalloutPick) => {
    choose(pick);
    if (!pick) return;
    mapPanel.show();
    toMap(true);
  };

  const accept = (proposal?: ZoneProposal) =>
    apply(
      () => send(`${base}/proposals`, "POST", { map, ...(proposal && { id: proposal.id }) }),
      // The bar with "Cofnij" says it. Nothing left to add: somebody was faster, and the refresh shows it.
      () => null,
      ({ ids, at }) => setAccepted(ids && ids.length > 0 && at ? { ids, at } : null)
    );
  const undoAccept = () =>
    accepted &&
    apply(
      () => send(`${base}/proposals`, "DELETE", { map, ...accepted }),
      ({ removed = 0, kept = 0 }) => t(kept > 0 ? "calloutMap.undoneKept" : "calloutMap.undone", { count: removed, kept }),
      () => setAccepted(null)
    );

  // ─── Hints ──────────────────────────────────────────────
  /** How to use the tool, or what just went wrong: over the map. */
  const mapHint = !draft
    ? undefined
    : notice === "piece"
      ? t("calloutMap.noticePiece")
      : notice === "corners"
        ? t("calloutMap.noticeCorners", { max: MAX_CORNERS })
        : notice === "crossed"
          ? t("calloutMap.noticeCrossed")
          : notice === "floor"
            ? t("calloutMap.noticeFloor")
            : draft.points.length < 3
              ? t("calloutMap.hintPaint")
              : tool === "corners" && draft.past.length < 3
                ? t("calloutMap.hintCorners")
                : undefined;
  /** What saving this shape means: next to the form. */
  const hints = useMemo(() => {
    if (!draft || draft.points.length < 3) return [];
    const { target, points } = draft;
    const out: string[] = [];
    const area = zoneArea(points);
    if (target.kind === "place") {
      if (area < zoneArea(draft.startPoints) * 0.93) out.push(t("calloutMap.hintGameErase", { name: target.place.short }));
      else if (teamId) out.push(t("calloutMap.hintConvertTeam"));
      else if (shapeChanged(draft)) out.push(t("calloutMap.hintConvert"));
    }
    const twin = target.kind !== "zone" && zones.find((z) => placeKey(z.name) === placeKey(draft.fields.name) && draft.fields.name.trim() !== "");
    if (twin) out.push(t("calloutMap.hintSameName", { name: twin.name }));
    // Same rule as the analysis: a smaller zone inside keeps its spot.
    const inside = zones.filter((z) => z.id !== editedZone && sameFloor(z.level, draft.level) && zoneArea(z.points) < area && covers(points, z.points));
    if (inside.length > 0) out.push(t("calloutMap.hintSmaller", { names: inside.slice(0, 4).map((z) => z.name).join(", ") + (inside.length > 4 ? "…" : "") }));
    return out.slice(0, 2);
  }, [draft, zones, teamId, editedZone, t]);

  // ─── Layout ─────────────────────────────────────────────
  const href = (next: { map?: string; team?: string; level?: string }) => {
    const q = new URLSearchParams({ map: next.map ?? map });
    const team = next.team ?? teamId ?? "";
    if (team) q.set("team", team);
    if ((next.level ?? level) === "lower" && !next.map) q.set("level", "lower");
    return `/callouts?${q}`;
  };
  const go = (next: Parameters<typeof href>[0]) => {
    guard(() => {
      close();
      router.push(href(next));
    });
  };
  const allOptions: CalloutOptions = {
    ctSpots: merge(options.ctSpots, zones.map((z) => z.ctSpot)),
    laneA: merge(options.laneA, zones.map((z) => z.laneA)),
    laneB: merge(options.laneB, zones.map((z) => z.laneB)),
  };

  const offersShown = editable && proposals.ready.length + proposals.skipped.length > 0;
  const picked = selected !== null;
  // The form has no arrow of its own, so its column never folds.
  const leftPanels = draft ? ["callouts.edit"] : [...(picked ? [CALLOUT_PANELS.pick] : []), ...(offersShown ? [CALLOUT_PANELS.proposals] : []), CALLOUT_PANELS.list];
  const bothOpen = mapPanel.open && (editing || (picked && pickPanel.open) || (offersShown && proposalsPanel.open) || listPanel.open);
  const mapHeight = editing
    ? "max-h-[52dvh] max-sm:max-h-[300px] @[60rem]/studio:h-[calc(100dvh-206px)] @[60rem]/studio:max-h-none @[60rem]/studio:min-h-[400px]"
    : "@[60rem]/studio:h-[calc(100dvh-109px)] @[60rem]/studio:min-h-[460px]";

  return (
    <Studio>
      <StudioHeader
        title={t("calloutMap.title")}
        center={
          <div className="mt-2 flex max-w-full flex-wrap items-center justify-center gap-2 @[45rem]/studio:mt-0">
            <ToolSelect aria-label={t("calloutMap.mapLabel")} className="!w-auto min-w-[104px] max-w-full" value={map} onChange={(e) => go({ map: e.target.value })}>
              {maps.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.label}
                </option>
              ))}
            </ToolSelect>
            {/* Without a team there is nothing to choose, only to know: a change here is everyone's. */}
            {editable && teams.length === 0 && <Badge>{t("calloutMap.shared")}</Badge>}
            {teams.length > 0 && (
              <ToolSelect aria-label={t("calloutMap.whose")} className="!w-auto min-w-0 max-w-[132px] sm:max-w-[180px]" value={teamId ?? ""} onChange={(e) => go({ team: e.target.value })}>
                <option value="">{t("calloutMap.shared")}</option>
                {teams.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </ToolSelect>
            )}
            {sided && (
              <Segmented
                size="sm"
                label={t("calloutMap.side")}
                value={side}
                onChange={setSide}
                options={[
                  { value: "CT", label: "CT", tone: "ct" },
                  { value: "T", label: "T", tone: "t" },
                ]}
                className="[&>button]:min-w-11 max-md:py-0 max-md:[&>button]:min-h-11"
              />
            )}
          </div>
        }
        meta={
          editable &&
          !draft && (
            <Button type="button" variant="cta" disabled={!layer || busy} onClick={() => start({ kind: "new" })}>
              <Brush className="h-4 w-4" aria-hidden />
              <span aria-hidden className="sm:hidden">{t("calloutMap.paintShort")}</span>
              <span className="max-sm:sr-only">{t("calloutMap.paint")}</span>
            </Button>
          )
        }
      />
      {/* Room for the floating "Cofnij" bar, so it never covers the last name. */}
      <div ref={frame} className={cn(accepted && !draft && "max-lg:pb-20")}>
        <StudioColumns
          // On a phone the map comes first. Beside the list it takes all the room that is left.
          className={cn(
            "[&>*:last-child]:order-first [&>*:last-child]:border-b [&>*:last-child]:border-[var(--border)] [&>*:first-child]:border-b-0 @[60rem]/studio:[&>*:last-child]:order-none @[60rem]/studio:[&>*:last-child]:border-b-0",
            bothOpen && "@[60rem]/studio:grid-cols-[340px_minmax(0,1fr)]"
          )}
          left={{
            panels: leftPanels,
            content: draft ? (
              <CalloutEditor
                key={targetKey}
                draft={draft}
                zones={zones}
                places={places}
                options={allOptions}
                busy={busy}
                error={error}
                hints={hints}
                onFields={(fields) => {
                  setError("");
                  setDraft((d) => d && { ...d, fields: { ...d.fields, ...fields } });
                }}
                onTarget={(value) => {
                  const zone = zones.find((z) => value === `zone:${z.id}`);
                  const place = places.find((p) => value === `place:${p.raw}`);
                  start(zone ? { kind: "zone", zone } : place ? { kind: "place", place } : { kind: "new" });
                }}
                onSave={save}
                onCancel={() => guard(close)}
                onRemove={removal}
              />
            ) : (
              <>
                <PickPanel pick={selected} zones={zones} places={places} proposals={proposals} editable={editable && !!layer} busy={busy} onEdit={start} onAccept={accept} />
                {offersShown && (
                  <ProposalsPanel
                    split={proposals}
                    info={layer !== null}
                    shown={showProposals}
                    selected={selected}
                    busy={busy}
                    onShown={(on) => {
                      setShowProposals(on);
                      if (selected?.kind === "proposal") setSelected(null);
                    }}
                    onPick={(id) => {
                      setShowProposals(true);
                      show({ kind: "proposal", id });
                    }}
                    onAccept={accept}
                  />
                )}
                <PlaceList rows={rows} counted={current !== null} selected={selected} onPick={show} fieldless={fieldless} onDraw={(place) => start({ kind: "place", place })}>
                  {editable && teamId && hiddenZones.length > 0 && (
                    <HiddenZones zones={hiddenZones} busy={busy} onRestore={(z) => apply(() => send(`${base}/${z.id}`, "DELETE"), () => t("calloutMap.restored", { name: z.name }))} />
                  )}
                </PlaceList>
              </>
            ),
          }}
          right={{
            panels: [CALLOUT_PANELS.map],
            content: (
              <Panel
                id={CALLOUT_PANELS.map}
                title={t("calloutMap.mapLabel")}
                className="@[60rem]/studio:sticky @[60rem]/studio:top-0 @[60rem]/studio:!grow-0"
                actions={
                  <span className="ml-auto flex min-w-0 items-center gap-2">
                    {accepted && !draft && <AcceptedBar accepted={accepted} busy={busy} onUndo={undoAccept} onClose={() => setAccepted(null)} />}
                    {floorMode === "switch" && (
                      <Segmented
                        size="sm"
                        label={t("calloutMap.floor")}
                        value={level === "lower" ? "lower" : "upper"}
                        onChange={(l) => go({ level: l })}
                        options={[
                          { value: "upper", label: t("calloutMap.upper") },
                          { value: "lower", label: t("calloutMap.lower") },
                        ]}
                        className="max-md:py-0 max-md:[&>button]:min-h-11"
                      />
                    )}
                    {/* Not in the server's HTML: the popover's id there can differ from the browser's. */}
                    {layer && (
                      <InfoPopover label={t("calloutMap.infoButton")}>
                        <span className="block space-y-2">
                          <span className="block">{t("calloutMap.info")}</span>
                          <span className="block">{t("calloutMap.infoLines")}</span>
                          {teams.length > 0 && <span className="block">{t("calloutMap.infoTeam", { team: teams[0].name })}</span>}
                          {editable && <span className="block">{t(teamId ? "calloutMap.infoTeamEdit" : "calloutMap.infoShared")}</span>}
                        </span>
                      </InfoPopover>
                    )}
                  </span>
                }
              >
                <div ref={workspace}>
                  <CalloutCanvas
                    ref={canvas}
                    label={t("calloutMap.canvas", { map: maps.find((m) => m.name === map)?.label ?? map })}
                    map={map}
                    radar={radar}
                    plane={plane}
                    floors={floors}
                    scene={scene}
                    side={side}
                    zones={zones}
                    selected={selected}
                    onPick={choose}
                    proposals={layerProposals}
                    litOf={litOf}
                    draft={draft}
                    tool={tool}
                    brush={brush}
                    walls={walls}
                    corner={corner}
                    onCorner={setCorner}
                    onShape={(points, floor) => setDraft((d) => d && withShape(d, points, floor))}
                    onNotice={setNotice}
                    hint={mapHint}
                    className={cn("aspect-[var(--map-aspect)] @[60rem]/studio:aspect-auto", mapHeight)}
                  />
                  {draft && (
                    <CalloutToolbar
                      tool={tool}
                      onTool={(next) => {
                        setTool(next);
                        // Corners need room between them to be grabbed.
                        if (next === "corners") canvas.current?.focus(draft.points, draft.level);
                        setCorner(null);
                        setNotice(null);
                      }}
                      brush={brush}
                      onBrush={setBrush}
                      walls={walls}
                      onWalls={setWalls}
                      draft={draft}
                      corner={corner}
                      onUndo={() => step(undo)}
                      onRedo={() => step(redo)}
                      onDeleteCorner={deleteCorner}
                    />
                  )}
                </div>
              </Panel>
            ),
          }}
        />
      </div>
      <CalloutConfirm question={question} onClose={() => setQuestion(null)} />
    </Studio>
  );
}

const merge = (a: string[], b: string[]) => [...new Set([...a, ...b])].filter(Boolean);

/** Is a clear part of the smaller zone inside the polygon (more than a shared border)? */
function covers(outer: Pt[], inner: Pt[]): boolean {
  const xs = inner.map((p) => p[0]);
  const ys = inner.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.max(...xs) - x0, Math.max(...ys) - y0];
  let own = 0;
  let shared = 0;
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++) {
      const [x, y] = [x0 + ((i + 0.5) / 12) * w, y0 + ((j + 0.5) / 12) * h];
      if (!insidePolygon(x, y, inner)) continue;
      own++;
      if (insidePolygon(x, y, outer)) shared++;
    }
  return own > 0 && shared / own > 0.1;
}
