"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ListVideo } from "lucide-react";
import { buttonVariants, InfoPopover } from "@/components/ui";
import { Panel, ReplayLink, StudioColumns } from "@/components/studio";
import { SIDE_VAR } from "@/components/studio/tones";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { ItemTone, KillLine, Marks, Moment, NadeMark, ViewData, ViewGroup, ViewItem } from "@/lib/team/map-view";
import { PlayMap, type PlayMapCallout } from "../play-map";
import { MapOverlay } from "./map-overlay";
import { NADE_VAR } from "../play-map";
import { drawMarks, nadeBadge } from "./marks";
import { ToBoard } from "./to-board";

/** The whole map stays in view on a wide, low window. */
const MAP_FIT = "relative mx-auto lg:max-w-[max(36rem,calc((100dvh-18rem)*1.14))]";

interface ExplorerProps {
  view: "setups" | "plays" | "utility" | "duels" | "rounds";
  map: string;
  mapName: string;
  data: ViewData;
  title: string;
  info?: string;
  empty: React.ReactNode;
  callouts: PlayMapCallout[];
  /** Texts with a plural, already counted on the server: "Obejrzyj 11 rund" per entry. */
  watch: Record<number, string>;
  /** Public page: no replay, no boards. */
  shared?: boolean;
  teamId?: string;
  /** Filters of this view only. */
  filters?: React.ReactNode;
  /** Panel under the list. */
  below?: { id: string; content: React.ReactNode };
  footer?: React.ReactNode;
  /** The one lime button, in the list's header. */
  action?: React.ReactNode;
}

const TONE_BG: Record<ItemTone, string> = { good: "bg-[var(--good)]", mistake: "bg-[var(--mistake)]", even: "bg-[var(--text-tertiary)]", few: "border border-[var(--text-tertiary)]" };

const DETAILS_KEY = { setups: "teamMap.detailsSetups", plays: "teamMap.detailsSetups", utility: "teamMap.detailsUtility", duels: "teamMap.detailsDuels", rounds: "teamMap.detailsRounds" } as const;

const roundParam = (data: ViewData, m: Moment) => {
  const [match, nr] = data.rounds[m.r];
  return `${data.matches[match].id}.${nr}`;
};

/**
 * List on the left, map on the right, one selection: an entry shows its
 * typical picture, a round chip that round. The selection is in the address,
 * so coming back from the replay lands on the same picture.
 */
export function Explorer({ view, map, mapName, data, title, info, empty, callouts, watch, shared, teamId, filters, below, footer, action }: ExplorerProps) {
  const t = useT();
  const query = useSearchParams();
  const items = useMemo(() => data.groups.flatMap((g) => g.items), [data]);
  const [picked, setPicked] = useState(() => ({ id: query.get("sel"), round: query.get("r") }));
  const [open, setOpen] = useState<ReadonlySet<ViewGroup>>(() => new Set(data.groups.filter((g) => g.items.slice(g.fold).some((i) => g.fold != null && i.id === picked.id))));
  const visible = data.groups.flatMap((g) => (open.has(g) ? g.items : g.items.slice(0, g.fold)));
  const toggle = (g: ViewGroup) => {
    const next = new Set(open);
    if (!next.delete(g)) next.add(g);
    setOpen(next);
  };
  const mapBox = useRef<HTMLDivElement>(null);

  const item = items.find((i) => i.id === picked.id) ?? items[0];
  const found = item?.moments.findIndex((m) => roundParam(data, m) === picked.round) ?? -1;
  // -1 = the typical picture; an entry without one starts at its only round.
  const index = found >= 0 ? found : item?.typical ? -1 : 0;

  const pick = (id: string, moment: number) => {
    const m = moment >= 0 ? items.find((i) => i.id === id)?.moments[moment] : undefined;
    const round = m ? roundParam(data, m) : null;
    setPicked({ id, round });
    const url = new URL(window.location.href);
    url.searchParams.set("sel", id);
    if (round) url.searchParams.set("r", round);
    else url.searchParams.delete("r");
    window.history.replaceState(null, "", url);
  };
  const pickItem = (id: string) => {
    pick(id, -1);
    // Stacked on a phone the map is above the list: bring it back into view.
    const box = mapBox.current?.getBoundingClientRect();
    if (box && (box.top < -40 || box.top > window.innerHeight * 0.6)) mapBox.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const listId = `teammap.${view}`;
  const list = (
    <Panel
      id={listId}
      title={title}
      summary={item && <span className="truncate">{item.title}</span>}
      className={cn("order-2 last:border-b @[60rem]/studio:last:border-b-0", below && "grow-0")}
      actions={
        <div className="ml-auto flex items-center gap-3">
          {action}
          {info && <InfoPopover label={t("teamMap.infoLabel")}>{info}</InfoPopover>}
        </div>
      }
    >
      {filters && <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2 sm:px-5">{filters}</div>}
      {items.length === 0 ? <div className="p-6 text-center text-sm text-[var(--text-secondary)]">{empty}</div> : data.groups.map((g, i) => <Group key={i} group={g} open={open.has(g)} onToggle={() => toggle(g)} activeId={item.id} onPick={pickItem} />)}
      {footer}
    </Panel>
  );

  return (
    <StudioColumns
      // Stacked, the panels of both columns share one order: map, list, details, table.
      className="[&>*]:contents @[60rem]/studio:[&>*]:flex"
      left={{
        panels: below ? [listId, below.id] : [listId],
        content: (
          <>
            {list}
            {below?.content}
          </>
        ),
      }}
      right={{
        panels: ["teammap.preview", "teammap.details"],
        content: (
          // The app shell scrolls inside its own padding, the public page scrolls the window.
          <div className={cn("contents min-w-0 flex-col @[60rem]/studio:sticky @[60rem]/studio:flex", shared ? "@[60rem]/studio:top-0" : "@[60rem]/studio:-top-6")}>
            {item ? (
              <Preview
                mapRef={mapBox}
                view={view}
                map={map}
                mapName={mapName}
                data={data}
                items={items}
                visible={visible}
                item={item}
                index={index}
                callouts={callouts}
                watch={watch[item.total]}
                shared={shared}
                teamId={teamId}
                onMoment={(i) => pick(item.id, i)}
                onItem={pickItem}
              />
            ) : (
              <Panel id="teammap.preview" title={t("studio.preview")} className="order-1">
                <div className="bg-[var(--canvas)]">
                  <PlayMap map={map} label={mapName} callouts={callouts} className={MAP_FIT} />
                </div>
              </Panel>
            )}
          </div>
        ),
      }}
    />
  );
}

// ─── List ────────────────────────────────────────────────

function Group({ group, open, onToggle, activeId, onPick }: { group: ViewGroup; open: boolean; onToggle: () => void; activeId: string; onPick: (id: string) => void }) {
  const t = useT();
  const head = group.title || group.cols.length > 0;
  const hidden = open || group.fold == null ? 0 : group.items.length - group.fold;
  const Chevron = open ? ChevronUp : ChevronDown;
  if (group.fold === 0)
    return (
      <section className="border-b border-[var(--border)] last:border-b-0">
        <FoldButton open={open} onToggle={onToggle}>
          <span className="flex-1 text-left">{group.title}</span>
          <span className="font-mono tabular-nums">{group.items.length}</span>
          <Chevron aria-hidden className="h-4 w-4" />
        </FoldButton>
        {open && <Rows items={group.items} activeId={activeId} onPick={onPick} />}
      </section>
    );
  return (
    <section className="border-b border-[var(--border)] last:border-b-0">
      {head && (
        <div className="flex min-h-8 items-center gap-2 px-3 sm:gap-3 pt-1 text-xs text-[var(--text-secondary)] sm:px-5">
          <h3 className="min-w-0 flex-1 truncate font-medium">{group.title}</h3>
          {group.cols.map((c) => (
            <span key={c} className="w-12 shrink-0 text-right sm:w-14">
              {c}
            </span>
          ))}
        </div>
      )}
      <Rows items={hidden ? group.items.slice(0, group.fold) : group.items} activeId={activeId} onPick={onPick} />
      {group.fold != null && (
        <FoldButton open={open} onToggle={onToggle}>
          <span className="flex-1 text-left">{t(open ? "teamMap.less" : "teamMap.more")}</span>
          {hidden > 0 && <span className="font-mono tabular-nums">{hidden}</span>}
          <Chevron aria-hidden className="h-4 w-4" />
        </FoldButton>
      )}
    </section>
  );
}

function FoldButton({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex min-h-10 w-full items-center gap-2 px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 pointer-coarse:min-h-11"
    >
      {children}
    </button>
  );
}

function Rows({ items, activeId, onPick }: { items: ViewItem[]; activeId: string; onPick: (id: string) => void }) {
  return (
    <ul>
      {items.map((i) => (
        <li key={i.id}>
          <Row item={i} active={i.id === activeId} onPick={() => onPick(i.id)} />
        </li>
      ))}
    </ul>
  );
}

function Row({ item, active, onPick }: { item: ViewItem; active: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={active}
      className={cn(
        "flex min-h-12 w-full items-center gap-2 px-3 sm:gap-3 py-1.5 text-left transition-colors focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5",
        active ? "bg-[var(--accent-muted)] shadow-[inset_3px_0_0_var(--accent)]" : "hover:bg-[var(--surface-2)]"
      )}
    >
      {item.round && (
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded font-mono text-sm tabular-nums", item.round[1] ? "bg-[var(--accent-2)] font-semibold text-[var(--on-accent)]" : "bg-[var(--surface-3)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)]")}>
          {item.round[0]}
        </span>
      )}
      {item.nade && <i aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: NADE_VAR[item.nade] }} />}
      {item.tone && <i aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", TONE_BG[item.tone])} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold leading-5 text-[var(--text-primary)]">
          {item.round && (
            <span className="mr-1.5 font-mono text-xs" style={{ color: SIDE_VAR[item.side] }}>
              {item.side}
            </span>
          )}
          {item.title}
        </span>
        {(item.why || item.sub) && (
          <span className="block truncate text-xs leading-4 text-[var(--text-secondary)]">
            {item.why && <span className="font-medium text-[var(--text-primary)]">{item.why}</span>}
            {item.why && item.sub && " · "}
            {item.sub}
          </span>
        )}
        {item.bar != null && !item.round && (
          <span aria-hidden className={cn("mt-1 block h-1 overflow-hidden rounded-full", item.tone ? "bg-[color-mix(in_srgb,var(--mistake)_70%,var(--surface-1))]" : "bg-[var(--surface-3)]", item.tone === "few" && "opacity-50")}>
            <span className="block h-full rounded-full" style={{ width: `${Math.round(item.bar * 100)}%`, background: item.tone ? "var(--good)" : SIDE_VAR[item.side] }} />
          </span>
        )}
      </span>
      {item.cells.map((c, i) => (
        <span key={i} className={cn("shrink-0 text-right font-mono text-sm tabular-nums", item.round ? "text-[var(--text-secondary)]" : "w-12 sm:w-14", i === 0 && !item.round ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
          {c}
        </span>
      ))}
    </button>
  );
}

// ─── Map ─────────────────────────────────────────────────

interface PreviewProps {
  mapRef: React.Ref<HTMLDivElement>;
  view: ExplorerProps["view"];
  map: string;
  mapName: string;
  data: ViewData;
  items: ViewItem[];
  /** Entries the list shows: only these are on the map. */
  visible: ViewItem[];
  item: ViewItem;
  index: number;
  callouts: PlayMapCallout[];
  watch?: string;
  shared?: boolean;
  teamId?: string;
  onMoment: (index: number) => void;
  onItem: (id: string) => void;
}

function Preview({ mapRef, view, map, mapName, data, items, visible, item, index, callouts, watch, shared, teamId, onMoment, onItem }: PreviewProps) {
  const t = useT();
  const moment = index >= 0 ? item.moments[index] : undefined;
  const marks: Marks = moment?.marks ?? item.typical?.marks ?? {};
  const clock = moment?.clock ?? item.typical?.clock ?? "";
  const opens = moment ?? item.moments[0];
  const [match, nr] = data.rounds[opens.r];
  const target = { matchId: data.matches[match].id, round: nr, tick: opens.tick };
  const typicalName = t(view === "setups" || view === "plays" ? "teamMap.typical" : "teamMap.together");
  // In the rounds view the arrows walk the list; elsewhere the rounds of the entry.
  const at = view === "rounds" ? items.indexOf(item) : index;
  const last = view === "rounds" ? items.length - 1 : item.moments.length - 1;
  const lowest = view === "rounds" || !item.typical ? 0 : -1;
  const step = (by: -1 | 1) => (view === "rounds" ? onItem(items[at + by].id) : onMoment(at + by));

  const drawn = drawMarks(data, item, marks);
  const others = view === "utility" ? visible.filter((i) => i !== item).flatMap((i) => i.typical?.marks.g ?? []) : [];
  const nades = [...others.map((g) => ({ type: g.type, x: g.at[0], y: g.at[1], dim: true })), ...(drawn.nades ?? [])];
  const cloud = view === "setups" && index < 0 ? item.moments.flatMap((m) => m.marks.p ?? []).map((p) => [p[0], p[1]] as const) : [];
  const spots =
    view === "utility"
      ? visible.flatMap((i) => (i.typical?.marks.g ?? []).map((g) => ({ id: i.id, at: g.at, active: i === item, label: i.title })))
      : view === "duels"
      ? [...new Set([...visible, item])].flatMap((i) => (i.at && i.tone ? [{ id: i.id, at: i.at, tone: i.tone, active: i === item, label: `${i.title} ${i.cells[0]}`, ...(i.tone !== "few" || i === item ? { text: i.cells[0], name: i.title } : {}) }] : []))
      : [];

  // A bubble named "A" already says where A is.
  const named = view === "duels" ? callouts.filter((c) => !spots.some((s) => "name" in s && s.name === c.text)) : callouts;
  // The typical picture is drawn from one round (`moments[0]`); its grenades are counted over all of them.
  const source = index < 0 && (view === "setups" || view === "plays") ? t(marks.p ? "teamMap.standOf" : "teamMap.routeOf", { nr }) : "";

  const cols = data.groups.find((g) => g.items.includes(item))?.cols ?? [];
  const facts = index < 0 ? item.facts : undefined;
  // One grenade over all its rounds is the entry itself; its throwers are the news.
  const listed = view === "utility" && index < 0 ? undefined : marks.g;
  const details = (facts?.length ?? 0) + (listed?.length ?? 0) + (marks.k?.length ?? 0) > 0;

  return (
    <>
      <Panel
        id="teammap.preview"
        title={t("studio.preview")}
        className={cn("order-1", details && "grow-0")}
        summary={
          <>
            <span className="truncate">{item.title}</span>
            {!shared && <ReplayLink target={target} size="icon" />}
          </>
        }
        actions={
          <>
            <div className="flex items-center font-mono text-sm font-semibold tabular-nums max-sm:ml-auto">
              <Step label={t("teamMap.prev")} disabled={at <= lowest} onClick={() => step(-1)} Icon={ChevronLeft} />
              <span className="min-w-9 text-center">{moment ? `R${nr}` : <span className="font-sans font-medium">{typicalName}</span>}</span>
              <Step label={t("teamMap.next")} disabled={at >= last} onClick={() => step(1)} Icon={ChevronRight} />
            </div>
            {clock && <span className="font-mono text-sm tabular-nums text-[var(--text-secondary)] max-sm:hidden">{clock}</span>}
            {!shared && <ReplayLink target={target} className="ml-auto max-sm:hidden" />}
          </>
        }
      >
        <div ref={mapRef} className="flex scroll-mt-14 flex-wrap items-baseline gap-x-4 gap-y-0.5 border-b border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] sm:px-5">
          <p className="min-w-0 max-w-full truncate">
            {item.round && (
              <span className="mr-1.5 font-mono" style={{ color: SIDE_VAR[item.side] }}>
                {item.side}
              </span>
            )}
            <span className="text-[15px] font-semibold leading-5 text-[var(--text-primary)]">{item.title}</span>
            {view === "plays" && item.sub && item.id !== "none" && ` · ${item.sub}`}
            {view === "rounds" && [item.why, ...item.cells].map((x) => x && ` · ${x}`)}
          </p>
          <dl className="flex gap-x-3">
            {cols.map((c, i) => (
              <div key={c} className="flex items-baseline gap-1">
                <dt>{c}</dt>
                <dd className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{item.cells[i]}</dd>
              </div>
            ))}
          </dl>
          {source ? <span className="sm:ml-auto">{source}</span> : moment && clock && <span className="ml-auto font-mono tabular-nums sm:hidden">{clock}</span>}
        </div>
        <div className="bg-[var(--canvas)]">
          <div className={MAP_FIT}>
            <PlayMap map={map} label={`${mapName}: ${item.title}${moment ? `, R${nr}` : ""}`} callouts={named} {...drawn} nades={nades} />
            {(cloud.length > 0 || spots.length > 0) && <MapOverlay map={map} cloud={cloud} cloudColor={SIDE_VAR[item.side]} spots={spots} onSpot={onItem} />}
          </div>
        </div>
        <div className={cn("flex flex-col gap-3 px-3 py-3 sm:px-5", view === "rounds" && !moment?.note && "sm:hidden")}>
          {!shared && <ReplayLink target={target} size="block" className="sm:hidden" />}
          {moment?.note && <p className="text-sm text-[var(--text-secondary)]">{moment.note}</p>}
          {view !== "rounds" && <Chips data={data} item={item} index={index} typicalName={item.typical && typicalName} onMoment={onMoment} />}
          {!shared && (item.playlist || (teamId && (view === "setups" || view === "plays"))) && (
            <div className="flex flex-wrap items-center gap-2">
              {item.playlist && watch && (
                <Link href={item.playlist} className={cn(buttonVariants({ variant: "cta", size: "sm" }), "pointer-coarse:h-11")}>
                  <ListVideo aria-hidden className="h-4 w-4" />
                  {watch}
                </Link>
              )}
              {teamId && (view === "setups" || view === "plays") && (marks.p || marks.w) && (
                <ToBoard teamId={teamId} map={map} side={item.side} name={[item.title, view === "plays" && item.sub].filter(Boolean).join(" · ")} marks={marks} players={marks.p ?? moment?.start ?? item.typical?.start ?? []} names={data.names} />
              )}
            </div>
          )}
        </div>
      </Panel>
      {details && (
        <Panel id="teammap.details" className="order-3" title={t(DETAILS_KEY[view])}>
          <div className="flex flex-col gap-3 px-3 py-3 sm:px-5">
            {facts && <Facts facts={facts} />}
            {listed && listed.length > 0 && <Nades data={data} marks={marks} nades={listed} />}
            {marks.k && marks.k.length > 0 && <Kills data={data} kills={marks.k} side={item.side} />}
          </div>
        </Panel>
      )}
    </>
  );
}

function Step({ label, disabled, onClick, Icon }: { label: string; disabled: boolean; onClick: () => void; Icon: typeof ChevronLeft }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      className="grid h-8 w-7 place-items-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-3)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-30 pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <Icon aria-hidden className="h-4 w-4" />
    </button>
  );
}

/** The rounds behind an entry, demo by demo; a chip shows that round on the map. */
function Chips({ data, item, index, typicalName, onMoment }: { data: ViewData; item: ViewItem; index: number; typicalName?: string; onMoment: (i: number) => void }) {
  const t = useT();
  const matches = new Map<number, number[]>();
  item.moments.forEach((m, i) => {
    const match = data.rounds[m.r][0];
    matches.set(match, [...(matches.get(match) ?? []), i]);
  });
  const chip = "grid h-8 min-w-8 place-items-center rounded px-1.5 font-mono text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] pointer-coarse:h-11 pointer-coarse:min-w-11";
  const current = "outline outline-2 outline-offset-1 outline-[var(--text-primary)]";
  return (
    <div className="-m-1 flex gap-x-5 gap-y-2.5 overflow-x-auto p-1 [scrollbar-width:none] sm:flex-wrap" role="group" aria-label={t("teamMap.colRounds")}>
      {typicalName && (
        <button type="button" onClick={() => onMoment(-1)} aria-pressed={index < 0} className={cn(chip, "shrink-0 self-end border border-[var(--border-hover)] px-2.5 font-sans text-[var(--text-primary)]", index < 0 && current)}>
          {typicalName}
        </button>
      )}
      {[...matches].sort((a, b) => a[0] - b[0]).map(([match, own]) => (
        <div key={match} className="shrink-0">
          <p className="mb-1 truncate text-xs text-[var(--text-secondary)]">{data.matches[match].label}</p>
          <div className="flex gap-1.5 sm:flex-wrap">
            {[...own]
              .sort((a, b) => data.rounds[item.moments[a].r][1] - data.rounds[item.moments[b].r][1])
              .map((i) => {
                const m = item.moments[i];
                const [, nr, won] = data.rounds[m.r];
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onMoment(i)}
                    aria-pressed={i === index}
                    aria-label={`${t(won ? "studio.roundWon" : "studio.roundLost", { nr })}${m.duel == null ? "" : `, ${t(m.duel ? "teamMap.kill" : "teamMap.death")}`}`}
                    className={cn(
                      chip,
                      m.duel != null
                        ? m.duel
                          ? "bg-[var(--good-muted)] text-[var(--good)]"
                          : "bg-[var(--mistake-muted)] text-[var(--mistake)]"
                        : won
                          ? "bg-[var(--accent-2)] font-semibold text-[var(--on-accent)]"
                          : "bg-[var(--surface-3)] text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)]",
                      i === index && current
                    )}
                  >
                    {nr}
                  </button>
                );
              })}
          </div>
        </div>
      ))}
      {item.total > item.moments.length && <span className="self-end pb-1.5 font-mono text-xs text-[var(--text-tertiary)]">{t("teamMap.moreRounds", { n: item.total - item.moments.length })}</span>}
    </div>
  );
}

function Facts({ facts }: { facts: NonNullable<ViewItem["facts"]> }) {
  return facts.map(({ title, rows }, i) => (
    <div key={i}>
      {title && <h3 className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">{title}</h3>}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-2">
            <dt className="min-w-0 text-[var(--text-primary)]">{label}</dt>
            <dd className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  ));
}

function Nades({ data, marks, nades }: { data: ViewData; marks: Marks; nades: NadeMark[] }) {
  const t = useT();
  const name: Record<string, string> = { SMOKE: t("playMap.smoke"), MOLOTOV: t("playMap.molotov"), FLASH: t("playMap.flash"), HE: t("playMap.he") };
  return (
    <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
      {nades.map((g, i) => (
        <li key={i} className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-8 shrink-0 font-mono font-semibold tabular-nums" style={{ color: NADE_VAR[g.type] }}>
            {nadeBadge(marks, i)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[var(--text-primary)]">
              {name[g.type] ?? g.type} {data.places[g.place]}
            </span>
            <span className="block truncate text-xs text-[var(--text-secondary)]">
              {g.fromPlace != null && `${t("teamMap.from", { place: data.places[g.fromPlace] })} · `}
              {data.names[g.by]}
            </span>
          </span>
          <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">{g.clock}</span>
        </li>
      ))}
    </ul>
  );
}

function Kills({ data, kills, side }: { data: ViewData; kills: KillLine[]; side: "CT" | "T" }) {
  const enemy = side === "CT" ? "T" : "CT";
  const color = (ours: boolean) => ({ color: SIDE_VAR[ours ? side : enemy] });
  return (
    <ol className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      {kills.map(([clock, killer, victim, ours, weapon], i) => (
        <li key={i} className="flex min-w-0 items-baseline gap-2">
          <span className="w-14 shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">{clock}</span>
          <span className="min-w-0 flex-1 truncate">
            {killer >= 0 && <span style={color(!ours)}>{data.names[killer]}</span>}
            <span className="text-[var(--text-tertiary)]"> × </span>
            <span style={color(!!ours)}>{data.names[victim]}</span>
          </span>
          <span className="shrink-0 text-xs text-[var(--text-secondary)]">{weapon}</span>
        </li>
      ))}
    </ol>
  );
}
