"use client";

import { ChevronRight } from "lucide-react";
import type { ProposalSplit, ZoneProposal } from "@/lib/team/zone-proposals";
import type { Zone } from "@/lib/team/zones";
import { useT } from "@/lib/i18n/client";
import { Button } from "@/components/ui";
import { ToggleRow } from "@/components/tools/segmented";
import { cn } from "@/lib/utils/cn";
import type { DraftTarget } from "./callout-draft";
import type { CalloutPick, CalloutPlace } from "./callout-types";

const cardClass = "rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3 sm:p-4";
const laneText = (p: { laneA: string; laneB: string }) => [p.laneA && `A: ${p.laneA}`, p.laneB && `B: ${p.laneB}`].filter(Boolean).join(" · ");

/** The name picked on the map: what the analysis makes of it, and the way to change it. */
export function PickCard({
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
  if (!item)
    return (
      <p className={cn(cardClass, "text-sm text-[var(--text-tertiary)]")}>
        {places.length === 0 && zones.length === 0 ? t("calloutMap.noDemos") : t("calloutMap.pickHint")}
      </p>
    );
  const target: DraftTarget = zone ? { kind: "zone", zone } : proposal ? { kind: "proposal", proposal } : { kind: "place", place: place! };
  return (
    <section className={cn(cardClass, "space-y-3")} aria-live="polite">
      <div>
        <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">{place ? place.short : zone ? zone.name : proposal!.name}</h2>
        <p className="text-[13px] text-[var(--text-tertiary)]">
          {zone ? t(zone.team ? "calloutMap.drawnTeam" : "calloutMap.drawn") : proposal ? t("calloutMap.suggested") : t("calloutMap.fromGame", { name: place!.human })}
        </p>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <dt className="text-[var(--text-tertiary)]">{t("calloutMap.ct")}</dt>
        <dd className={item.ctSpot ? "font-semibold text-[var(--ct-blue)]" : "text-[var(--text-tertiary)]"}>{item.ctSpot || t("calloutMap.none")}</dd>
        <dt className="text-[var(--text-tertiary)]">{t("calloutMap.t")}</dt>
        <dd className={laneText(item) ? "font-semibold text-[var(--t-gold)]" : "text-[var(--text-tertiary)]"}>{laneText(item) || t("calloutMap.none")}</dd>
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
    </section>
  );
}

/** Ready-made zones to accept: nothing here counts in the analysis before that. */
export function ProposalsCard({
  split,
  shown,
  busy,
  onShown,
  onPick,
  onAcceptAll,
}: {
  split: ProposalSplit;
  shown: boolean;
  busy: boolean;
  onShown: (on: boolean) => void;
  onPick: (id: number) => void;
  onAcceptAll: () => void;
}) {
  const t = useT();
  const { ready, skipped } = split;
  if (ready.length + skipped.length === 0) return null;
  return (
    <section className={cn(cardClass, "space-y-3")}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-base font-semibold text-[var(--text-primary)]">{t("calloutMap.proposals")}</h2>
        <span className="font-mono text-sm text-[var(--text-secondary)]">{ready.length}</span>
      </div>
      <p className="text-[13px] text-[var(--text-tertiary)]">{t("calloutMap.proposalsInfo")}</p>
      <ToggleRow label={t("calloutMap.showProposals")} checked={shown} onChange={onShown} />
      {ready.length > 0 && (
        <Button type="button" className="w-full" disabled={busy} onClick={onAcceptAll}>
          {t("calloutMap.acceptAll")} <span className="font-mono">({ready.length})</span>
        </Button>
      )}
      {skipped.length > 0 && (
        <Fold title={t("calloutMap.skipped")} count={skipped.length}>
          {skipped.map(({ proposal, reason, zone }) => (
            <li key={proposal.id}>
              <RowButton onClick={() => onPick(proposal.id)}>
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-[var(--text-primary)]">{proposal.name}</span>
                  <span className="block truncate text-[13px] text-[var(--text-tertiary)]">{t(reason === "name" ? "calloutMap.skippedName" : "calloutMap.skippedOverlap", { zone })}</span>
                </span>
              </RowButton>
            </li>
          ))}
        </Fold>
      )}
    </section>
  );
}

/** Shared zones a team removed, with the way back. */
export function HiddenZones({ zones, busy, onRestore }: { zones: Zone[]; busy: boolean; onRestore: (zone: Zone) => void }) {
  const t = useT();
  return (
    <section className={cn(cardClass, "space-y-1")}>
      <h2 className="label-overline text-[var(--text-tertiary)]">{t("calloutMap.hidden")}</h2>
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
export function PlaceList({ zones, places, selected, onPick }: { zones: Zone[]; places: CalloutPlace[]; selected: CalloutPick; onPick: (pick: CalloutPick) => void }) {
  const t = useT();
  if (zones.length + places.length === 0) return null;
  const row = (key: string, name: string, note: string, item: { ctSpot: string; laneA: string; laneB: string }, pick: CalloutPick, on: boolean) => (
    <li key={key}>
      <RowButton pressed={on} onClick={() => onPick(on ? null : pick)}>
        <span className="min-w-0 truncate">
          <span className="font-semibold text-[var(--text-primary)]">{name}</span>
          {note && <span className="ml-1.5 text-[13px] text-[var(--text-tertiary)]">{note}</span>}
        </span>
        <span className="ml-auto shrink-0 pl-2 text-right text-[13px]">
          {item.ctSpot && <span className="text-[var(--ct-blue)]">{item.ctSpot}</span>}
          {laneText(item) && <span className="ml-2 text-[var(--t-gold)]">{laneText(item)}</span>}
        </span>
      </RowButton>
    </li>
  );
  return (
    <section className={cn(cardClass, "py-1 sm:py-1")}>
      <Fold title={t("calloutMap.list")} count={zones.length + places.length}>
        {[...zones]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((z) => row(z.id, z.name, t(z.team ? "calloutMap.drawnTeam" : "calloutMap.drawn"), z, { kind: "zone", id: z.id }, selected?.kind === "zone" && selected.id === z.id))}
        {places.map((p) => row(p.raw, p.short, p.short === p.human ? "" : p.human, p, { kind: "place", raw: p.raw }, selected?.kind === "place" && selected.raw === p.raw))}
      </Fold>
    </section>
  );
}

function Fold({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden />
        {title}
        <span className="ml-auto font-mono text-[var(--text-tertiary)]">{count}</span>
      </summary>
      <ul className="divide-y divide-[var(--divider)] pb-2">{children}</ul>
    </details>
  );
}

function RowButton({ pressed, onClick, children }: { pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm transition-colors hover:bg-[rgba(190,160,255,0.06)] focus-visible:outline-none focus-visible:shadow-[0_0_0_3px_var(--accent-glow)]",
        pressed && "bg-[var(--accent-muted)]"
      )}
    >
      {children}
    </button>
  );
}
