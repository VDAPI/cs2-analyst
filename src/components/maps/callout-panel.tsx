"use client";

import { useEffect, useRef } from "react";
import { Brush, Check, ChevronDown, X } from "lucide-react";
import type { ProposalSplit, ZoneProposal } from "@/lib/team/zone-proposals";
import { placeKey } from "@/lib/team/map-lanes";
import type { Zone } from "@/lib/team/zones";
import { useT } from "@/lib/i18n/client";
import { Button, InfoPopover } from "@/components/ui";
import { Panel } from "@/components/studio";
import { ToggleRow } from "@/components/tools/segmented";
import { cn } from "@/lib/utils/cn";
import type { DraftTarget } from "./callout-draft";
import { laneText, type CalloutRow } from "./callout-rows";
import { samePick, type CalloutPick, type CalloutPlace } from "./callout-types";

export const CALLOUT_PANELS = { map: "callouts.map", pick: "callouts.pick", proposals: "callouts.proposals", list: "callouts.list" };

const note = "text-[13px] text-[var(--text-tertiary)]";

/** The name picked on the map: what the analysis makes of it, and the way to change it. Stays in view above a long list. */
export function PickPanel({
  pick,
  zones,
  places,
  proposals,
  editable,
  busy,
  onEdit,
  onAccept,
}: {
  pick: CalloutPick;
  zones: Zone[];
  places: CalloutPlace[];
  proposals: ProposalSplit;
  editable: boolean;
  busy: boolean;
  onEdit: (target: DraftTarget) => void;
  onAccept: (proposal: ZoneProposal) => void;
}) {
  const t = useT();
  const zone = pick?.kind === "zone" ? zones.find((z) => z.id === pick.id) : undefined;
  const place = pick?.kind === "place" ? places.find((p) => p.raw === pick.raw) : undefined;
  const ready = pick?.kind === "proposal" ? proposals.ready.find((p) => p.id === pick.id) : undefined;
  const skipped = pick?.kind === "proposal" ? proposals.skipped.find((s) => s.proposal.id === pick.id) : undefined;
  const proposal = ready ?? skipped?.proposal;
  const item = zone ?? proposal ?? place;
  if (!item) return null;
  const target: DraftTarget = zone ? { kind: "zone", zone } : proposal ? { kind: "proposal", proposal } : { kind: "place", place: place! };
  const name = place ? place.short : zone ? zone.name : proposal!.name;
  const lanes = laneText([item]);
  const kind = zone ? t(zone.team ? "calloutMap.drawnTeam" : "calloutMap.drawn") : proposal ? t("calloutMap.suggested") : place!.human === place!.short ? "" : t("calloutMap.fromGame", { name: place!.human });
  return (
    <Panel
      id={CALLOUT_PANELS.pick}
      title={name}
      summary={item.ctSpot && <span className="font-sans text-[var(--ct-blue)]">{item.ctSpot}</span>}
      actions={kind && <span className={cn("ml-auto min-w-0 truncate", note)}>{kind}</span>}
      className="!grow-0 @[60rem]/studio:sticky @[60rem]/studio:top-0 @[60rem]/studio:z-10 @[60rem]/studio:bg-[var(--surface-1)]"
      bodyClassName="gap-3 px-3 py-3 sm:px-5"
    >
      <dl aria-live="polite" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <dt className="text-[var(--text-tertiary)]">{t("calloutMap.ct")}</dt>
        <dd className={item.ctSpot ? "font-semibold text-[var(--ct-blue)]" : "text-[var(--text-tertiary)]"}>{item.ctSpot || t("calloutMap.none")}</dd>
        <dt className="text-[var(--text-tertiary)]">{t("calloutMap.t")}</dt>
        <dd className={lanes ? "font-semibold text-[var(--t-gold)]" : "text-[var(--text-tertiary)]"}>{lanes || t("calloutMap.none")}</dd>
      </dl>
      {skipped && <p className="text-[13px] text-[var(--warning)]">{t(skipped.reason === "name" ? "calloutMap.skippedName" : "calloutMap.skippedOverlap", { zone: skipped.zone })}</p>}
      {editable && (
        <div className="flex gap-2">
          {ready && (
            <Button type="button" className="flex-1" disabled={busy} onClick={() => onAccept(ready)}>
              {t("calloutMap.accept")}
            </Button>
          )}
          <Button type="button" variant={ready ? "secondary" : "primary"} className="flex-1" disabled={busy} onClick={() => onEdit(target)}>
            {t("calloutMap.edit")}
          </Button>
        </div>
      )}
    </Panel>
  );
}

/** What one "accept" answered: enough to take exactly those zones back. */
export interface Accepted {
  ids: string[];
  at: string;
}

/** After accepting: how many zones were added, and the way back. In the map's bar; on small screens it floats like a toast. */
export function AcceptedBar({ accepted, busy, onUndo, onClose }: { accepted: Accepted; busy: boolean; onUndo: () => void; onClose: () => void }) {
  const t = useT();
  const undo = useRef<HTMLButtonElement>(null);
  // The button that was pressed is gone: the keyboard goes on from here.
  useEffect(() => {
    if (document.activeElement === document.body) undo.current?.focus({ preventScroll: true });
  }, [accepted]);
  return (
    <div
      role="status"
      className="flex items-center gap-2 text-sm max-lg:bg-[var(--surface-2)] max-lg:py-1.5 max-lg:pl-3 max-lg:pr-1.5 max-lg:fixed max-lg:inset-x-3 max-lg:bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom)+12px)] max-lg:z-40 max-lg:rounded-lg max-lg:border max-lg:border-[var(--border-hover)] max-lg:shadow-[var(--shadow-md)]"
    >
      <Check className="h-4 w-4 shrink-0 text-[var(--good)]" aria-hidden />
      <span className="min-w-0 flex-1 font-semibold text-[var(--text-primary)]">
        {t("calloutMap.accepted")} <span className="font-mono">{accepted.ids.length}</span>
      </span>
      <Button ref={undo} type="button" variant="secondary" size="sm" className="max-lg:h-11" disabled={busy} onClick={onUndo}>
        {t("calloutMap.undo")}
      </Button>
      <Button type="button" variant="ghost" size="icon" className="lg:h-9 lg:w-9" aria-label={t("common.close")} onClick={onClose}>
        <X className="h-4 w-4" aria-hidden />
      </Button>
    </div>
  );
}

/** Ready-made zones to accept: nothing here counts in the analysis before that. */
export function ProposalsPanel({
  split,
  info,
  shown,
  selected,
  busy,
  onShown,
  onPick,
  onAccept,
}: {
  split: ProposalSplit;
  /** Draw the (i): only in the browser, its id in the server's HTML can differ. */
  info: boolean;
  shown: boolean;
  selected: CalloutPick;
  busy: boolean;
  onShown: (on: boolean) => void;
  onPick: (id: number) => void;
  /** One name (every piece of it), or with no argument all of them. */
  onAccept: (proposal?: ZoneProposal) => void;
}) {
  const t = useT();
  const { ready, skipped } = split;
  const list = useRef<HTMLUListElement>(null);
  /** Row whose "accept" was pressed: the next name takes its place and the focus. */
  const acceptedRow = useRef<number | null>(null);
  useEffect(() => {
    if (acceptedRow.current === null) return;
    const rows = list.current?.querySelectorAll<HTMLButtonElement>("[data-accept]");
    rows?.[Math.min(acceptedRow.current, rows.length - 1)]?.focus({ preventScroll: true });
    acceptedRow.current = null;
  }, [ready]);
  const picked = selected?.kind === "proposal" ? selected.id : null;
  // Accepting takes a name whole, so a name in two pieces is one row.
  const names = new Map<string, ZoneProposal[]>();
  for (const p of ready) names.set(placeKey(p.name), [...(names.get(placeKey(p.name)) ?? []), p]);
  const rows = [...names.values()].sort((a, b) => a[0].name.localeCompare(b[0].name));
  return (
    <Panel
      id={CALLOUT_PANELS.proposals}
      title={t("calloutMap.proposals")}
      summary={rows.length}
      actions={
        <span className="ml-auto flex items-center gap-2">
          <span className="font-mono text-sm text-[var(--text-secondary)]">{rows.length}</span>
          <span className="h-6 w-6">{info && <InfoPopover label={t("calloutMap.infoButton")}>{t("calloutMap.proposalsInfo")}</InfoPopover>}</span>
        </span>
      }
      className="!grow-0"
      bodyClassName="gap-2 px-3 py-3 sm:px-5"
    >
      {ready.length > 0 && <ToggleRow label={t("calloutMap.showProposals")} checked={shown} onChange={onShown} />}
      {shown && ready.length > 0 && (
        // One main button at a time: with a name picked it is the one on its card.
        <Button type="button" variant={selected ? "secondary" : "primary"} className="w-full" disabled={busy} onClick={() => onAccept()}>
          {t("calloutMap.acceptAll")}
        </Button>
      )}
      {rows.length > 0 && (
        <Fold title={t("calloutMap.oneByOne")}>
          <ul ref={list} className="divide-y divide-[var(--divider)]">
            {rows.map((pieces, i) => (
              <li key={pieces[0].id} className="flex items-center gap-1 py-0.5">
                <RowButton pressed={pieces.some((p) => p.id === picked)} onClick={() => onPick(pieces[0].id)}>
                  <span className="min-w-0 truncate font-semibold text-[var(--text-primary)]">{pieces[0].name}</span>
                </RowButton>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  data-accept
                  aria-label={`${t("calloutMap.accept")}: ${pieces[0].name}`}
                  className="shrink-0 lg:scroll-mt-52"
                  disabled={busy}
                  onClick={() => {
                    acceptedRow.current = i;
                    onAccept(pieces[0]);
                  }}
                >
                  {t("calloutMap.accept")}
                </Button>
              </li>
            ))}
          </ul>
        </Fold>
      )}
      {skipped.length > 0 && (
        <Fold title={t("calloutMap.skipped")} count={skipped.length}>
          <ul className="divide-y divide-[var(--divider)]">
            {skipped.map(({ proposal, reason, zone }) => (
              <li key={proposal.id}>
                <RowButton pressed={proposal.id === picked} onClick={() => onPick(proposal.id)}>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-[var(--text-primary)]">{proposal.name}</span>
                    <span className="block truncate text-[13px] text-[var(--text-tertiary)]">{t(reason === "name" ? "calloutMap.skippedName" : "calloutMap.skippedOverlap", { zone })}</span>
                  </span>
                </RowButton>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </Panel>
  );
}

/** A list folded away inside a panel, with the panel's own arrow. */
function Fold({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <details className="group/fold">
      <summary className="-mx-1.5 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md px-1.5 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0 -rotate-90 transition-transform duration-150 group-open/fold:rotate-0" />
        {title}
        {count !== undefined && <span className="ml-auto font-mono text-[var(--text-tertiary)]">{count}</span>}
      </summary>
      {children}
    </details>
  );
}

/** Shared zones a team removed, with the way back. */
export function HiddenZones({ zones, busy, onRestore }: { zones: Zone[]; busy: boolean; onRestore: (zone: Zone) => void }) {
  const t = useT();
  return (
    <section className="space-y-1 border-b border-[var(--border)] px-3 py-3 sm:px-5">
      <h3 className="label-overline text-[var(--text-tertiary)]">{t("calloutMap.hidden")}</h3>
      {zones.map((z) => (
        <p key={z.id} className="flex min-h-11 items-center justify-between gap-2 text-sm text-[var(--text-secondary)]">
          <span className="min-w-0 truncate">{z.name}</span>
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => onRestore(z)}>
            {t("calloutMap.restore")}
          </Button>
        </p>
      ))}
    </section>
  );
}

/** Every name on the map as text: for the keyboard and screen readers, and to find one by name. */
export function PlaceList({
  rows,
  counted,
  selected,
  onPick,
  fieldless,
  onDraw,
  children,
}: {
  rows: CalloutRow[];
  /** The map is loaded, so names without ground are already left out. */
  counted: boolean;
  selected: CalloutPick;
  onPick: (pick: CalloutPick) => void;
  /** Names of the game with no field on the map: a click opens an empty shape with the name filled in. */
  fieldless: CalloutPlace[];
  onDraw: (place: CalloutPlace) => void;
  /** Above the names. */
  children?: React.ReactNode;
}) {
  const t = useT();
  const count = counted ? rows.length : undefined;
  return (
    <Panel id={CALLOUT_PANELS.list} title={t("calloutMap.list")} summary={count} actions={<span className="ml-auto font-mono text-sm text-[var(--text-secondary)]">{count}</span>} className="!grow-0">
      {children}
      {rows.length === 0 && <p className="px-3 py-3 text-sm text-[var(--text-tertiary)] sm:px-5">{t("calloutMap.noDemos")}</p>}
      <ul className="divide-y divide-[var(--divider)] px-1 sm:px-3">
        {rows.map(({ key, name, human, team, ctSpot, lanes, picks }) => {
          const at = picks.findIndex((p) => samePick(p, selected));
          const extra = team ? t("calloutMap.drawnTeam") : human;
          return (
            <li key={key}>
              <RowButton pressed={at >= 0} onClick={() => onPick(picks[at + 1] ?? null)}>
                <span className="min-w-0 truncate">
                  <span className="font-semibold text-[var(--text-primary)]">{name}</span>
                  {extra && <span className="ml-1.5 text-[13px] text-[var(--text-tertiary)]">{extra}</span>}
                </span>
                <span className="ml-auto shrink-0 pl-2 text-right text-[13px]">
                  {ctSpot && <span className="text-[var(--ct-blue)]">{ctSpot}</span>}
                  {lanes && <span className="ml-2 text-[var(--t-gold)]">{lanes}</span>}
                </span>
              </RowButton>
            </li>
          );
        })}
      </ul>
      {fieldless.length > 0 && (
        <div className="border-t border-[var(--divider)] px-3 sm:px-5">
          <Fold title={t("calloutMap.fieldless")} count={fieldless.length}>
            <ul className="-mx-2 divide-y divide-[var(--divider)]">
              {fieldless.map((place) => (
                <li key={place.raw}>
                  <RowButton onClick={() => onDraw(place)}>
                    <span className="min-w-0 flex-1 truncate font-semibold text-[var(--text-primary)]">{place.short}</span>
                    <Brush className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
                    <span className="sr-only">{t("calloutMap.paint")}</span>
                  </RowButton>
                </li>
              ))}
            </ul>
          </Fold>
        </div>
      )}
    </Panel>
  );
}

function RowButton({ pressed, onClick, children }: { pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLButtonElement>(null);
  // The card of the picked name lies over the top of the list: keep its row below it (the scroll margin).
  // Only for a row that was pressed itself: picked on the map, the page must not move under the pointer.
  useEffect(() => {
    if (pressed && window.innerWidth >= 1024 && document.activeElement === ref.current) ref.current?.scrollIntoView({ block: "nearest" });
  }, [pressed]);
  return (
    <button
      ref={ref}
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex min-h-11 w-full min-w-0 lg:scroll-mt-52 items-center gap-2 rounded-lg px-2 text-left text-sm transition-colors hover:bg-[rgba(190,160,255,0.06)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)]",
        pressed && "bg-[var(--accent-muted)] hover:bg-[var(--accent-muted)]"
      )}
    >
      {children}
    </button>
  );
}
