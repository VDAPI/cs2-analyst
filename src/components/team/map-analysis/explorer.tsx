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
import { counted } from "@/lib/team/counted";
import type { EventLine, ItemTone, Marks, Moment, NadeMark, ViewData, ViewGroup, ViewItem } from "@/lib/team/map-view";
import { focusCrop, mapCrop, onLowerFloor, radarPoint, type XY } from "@/lib/team/play-map";
import { NADE_VAR, PlayMap, type PlayMapCallout } from "../play-map";
import { Lead } from "./lead";
import { unbroken } from "./unbroken";
import { MapPick } from "./map-overlay";
import { drawMarks, nadeBadge } from "./marks";
import { ScrollStrip } from "./scroll-strip";
import { ToBoard } from "./to-board";

/** On a wide, low window the map is as tall as what is left between the headers above it and the rounds and buttons below. */
const MAP_FIT = "relative mx-auto lg:max-w-[max(24rem,var(--fit))]";
const mapFit = (map: string) => {
  const { w, h } = focusCrop(map, []);
  return { "--fit": `calc((100dvh - 27.5rem) * ${(w / h).toFixed(3)})` } as React.CSSProperties;
};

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
  /** What the view says at a glance; the facts of `data.lead` when left out. */
  lead?: React.ReactNode;
  /** Panel above the list; the facts of `data.lead` go on top of it instead of the list. */
  above?: { id: string; title: string; content: React.ReactNode };
  /** The team is the viewer's own. */
  own?: boolean;
  /** Panel under the list. */
  below?: { id: string; content: React.ReactNode };
  footer?: React.ReactNode;
  /** The one lime button, in the list's header. */
  action?: React.ReactNode;
}

const TONE_COLOR: Record<ItemTone, string | undefined> = { good: "var(--good)", worse: "var(--warning)", even: undefined };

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
export function Explorer({ view, map, mapName, data, title, info, empty, callouts, watch, shared, teamId, filters, lead, above, own, below, footer, action }: ExplorerProps) {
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

  // Untouched, the map shows what the first fact on top is about.
  const item = items.find((i) => i.id === picked.id) ?? items.find((i) => i.id === data.lead?.[0]?.item) ?? items[0];
  const found = item?.moments.findIndex((m) => roundParam(data, m) === picked.round) ?? -1;
  // -1 = the typical picture; an entry without one starts at its only round.
  const index = found >= 0 ? found : item?.typical ? -1 : 0;

  const pick = (id: string, moment: number) => {
    const folded = data.groups.find((g) => g.fold != null && !open.has(g) && g.items.slice(g.fold).some((i) => i.id === id));
    if (folded) toggle(folded);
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

  const facts = lead ?? (data.lead && <Lead facts={data.lead} color={items.every((i) => i.side === items[0].side) ? SIDE_VAR[items[0]?.side ?? "CT"] : "var(--text-primary)"} onPick={pickItem} />);
  const wideOnly = "hidden @[60rem]/studio:block";
  const listId = `teammap.${view}`;
  const list = (
    <Panel
      id={listId}
      title={title}
      summary={item && <span className="truncate">{item.title}</span>}
      className={cn("order-3 last:border-b @[60rem]/studio:last:border-b-0", below && "grow-0")}
      actions={
        <div className="ml-auto flex items-center gap-3">
          {action}
          {info && <InfoPopover label={t("teamMap.infoLabel")}>{info}</InfoPopover>}
        </div>
      }
    >
      {!above && facts && <div className={wideOnly}>{facts}</div>}
      {filters && <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2 sm:px-5">{filters}</div>}
      {items.length === 0 ? <div className="p-6 text-center text-sm text-[var(--text-secondary)]">{empty}</div> : data.groups.map((g, i) => <Group key={i} group={g} open={open.has(g)} onToggle={() => toggle(g)} activeId={item.id} onPick={pickItem} />)}
      {footer}
    </Panel>
  );

  return (
    <StudioColumns
      // Stacked, the panels of both columns share one order: map, its details, list, table.
      className="[&>*]:contents @[60rem]/studio:[&>*]:flex"
      left={{
        panels: [above?.id, listId, below?.id].flatMap((x) => x ?? []),
        content: (
          <>
            {/* Stacked, the facts come before the map. */}
            {facts && <div className="@[60rem]/studio:hidden">{facts}</div>}
            {above && (
              <Panel id={above.id} className="order-2 grow-0" title={above.title}>
                {facts && <div className={wideOnly}>{facts}</div>}
                {above.content}
              </Panel>
            )}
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
                own={own}
                onMoment={(i) => pick(item.id, i)}
                onItem={pickItem}
              />
            ) : (
              <Panel id="teammap.preview" title={t("studio.preview")} className="order-1">
                <div className="bg-[var(--canvas)]">
                  <div className={MAP_FIT} style={mapFit(map)}>
                    <PlayMap map={map} label={mapName} callouts={callouts} />
                  </div>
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
      {item.nr != null && (
        <span className="flex w-6 shrink-0 flex-col items-center gap-1">
          <span className="font-mono text-sm font-semibold leading-none tabular-nums text-[var(--text-primary)]">{item.nr}</span>
          <span aria-hidden className="flex gap-0.5">
            {item.nades?.map((type) => <i key={type} className="h-1.5 w-1.5 rounded-full first:last:w-3.5" style={{ background: NADE_VAR[type] }} />)}
          </span>
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[15px] font-semibold leading-5 text-[var(--text-primary)]">
          {item.round && (
            <span className="mr-1.5 font-mono text-xs" style={{ color: SIDE_VAR[item.side] }}>
              {item.side}
            </span>
          )}
          {item.title}
          {item.aside && <span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">{item.aside}</span>}
        </span>
        {(item.why || item.sub) && (
          <span className="line-clamp-2 text-xs leading-4 text-[var(--text-secondary)]">
            {item.why && (
              <span className="font-medium text-[var(--text-primary)]" style={{ color: item.tone ? TONE_COLOR[item.tone] : undefined }}>
                {item.why}
              </span>
            )}
            {item.why && item.sub && " · "}
            {item.sub && unbroken(item.sub)}
          </span>
        )}
        {item.bar != null && !item.round && (
          <span aria-hidden className="relative mt-1 block h-1 rounded-full bg-[var(--surface-3)]">
            <span className="block h-full rounded-full" style={{ width: `${Math.round(item.bar * 100)}%`, background: (item.tone && TONE_COLOR[item.tone]) ?? SIDE_VAR[item.side] }} />
            {item.mean != null && <span className="absolute -inset-y-0.5 w-0.5 bg-[var(--text-primary)] shadow-[0_0_0_1px_var(--surface-1)]" style={{ left: `${(item.mean * 100).toFixed(1)}%` }} />}
          </span>
        )}
      </span>
      {item.cells.map((c, i) => (
        <span key={i} className={cn("shrink-0 text-right font-mono text-sm tabular-nums", item.round ? "text-[var(--text-secondary)]" : "w-12 sm:w-14", i === 0 && !item.round ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
          {c}
          {item.notes?.[i] && <span className="block text-xs font-normal leading-4 text-[var(--text-secondary)]">{item.notes[i]}</span>}
        </span>
      ))}
    </button>
  );
}

// ─── Map ─────────────────────────────────────────────────

/** Other grenades on the map next to the open one. */
const OTHERS_DRAWN = 4;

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
  own?: boolean;
  onMoment: (index: number) => void;
  onItem: (id: string) => void;
}

function Preview({ mapRef, view, map, mapName, data, items, visible, item, index, callouts, watch, shared, teamId, own, onMoment, onItem }: PreviewProps) {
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

  const drawn = drawMarks(map, data, item, marks);
  // The open one and the most usual others: every grenade at once is a map of dots.
  const others = view === "utility" ? visible.filter((i) => i !== item).slice(0, OTHERS_DRAWN).flatMap((i) => (i.typical?.marks.g ?? []).map((g) => ({ i, g }))) : [];
  const nades = [...others.map(({ i, g }) => ({ type: g.type, x: g.at[0], y: g.at[1], dim: true, badge: `${i.nr}${g.key ?? ""}` })), ...(drawn.nades ?? [])];
  // Where they stood in the other rounds (setups), or before they went (plays).
  const cloud = index < 0 && (view === "setups" || view === "plays") ? item.moments.flatMap((m) => m.start ?? m.marks.p ?? []).map((p): XY => [p[0], p[1]]) : [];
  const spots =
    view === "duels" ? [...new Set([...visible, item])].flatMap((i) => (i.at ? [{ x: i.at[0], y: i.at[1], text: `${i.title} ${i.cells[0]}`, active: i === item, color: i.tone && TONE_COLOR[i.tone] }] : [])) : [];
  const picks: Array<{ id: string; at: [number, number] }> =
    view === "utility" ? others.map(({ i, g }) => ({ id: i.id, at: g.at })) : view === "duels" ? visible.flatMap((i) => (i.at ? [{ id: i.id, at: i.at }] : [])) : [];
  // On a map of two floors: everything this entry draws, in any round, so the picture stays put while stepping through them,
  // and the other entries of the same floor. Both floors at once only when the entry itself is on both.
  const at1024 = radarPoint(map);
  const pixels = (points: Array<readonly [number, number]>) => points.map(([x, y]) => at1024(x, y));
  const drawnPoints = pixels([...pointsOf(marks), ...(view === "utility" ? (marks.g ?? []).flatMap((g) => g.from ?? []) : []), ...(view === "rounds" ? [] : [item.typical, ...item.moments].flatMap((m) => pointsOf(m?.marks)))]);
  const below = onLowerFloor(map);
  const crop = mapCrop(map, [...drawnPoints, ...pixels(picks.map((p) => p.at)).filter((p) => drawnPoints.some((q) => below(q) === below(p)))]);
  // A pill named "A" already says where A is.
  const named = callouts.filter((c) => !spots.some((s) => s.text.startsWith(`${c.text} `)));
  const watchAll = !shared && item.playlist && watch ? { href: item.playlist, text: watch } : undefined;
  const cols = data.groups.find((g) => g.items.includes(item))?.cols ?? [];
  // The line under it already has the usual time.
  const time = moment || !item.cells.includes(clock) ? clock : "";
  const facts = index < 0 ? item.facts : undefined;
  // One grenade over all its rounds is the entry itself, and a round's grenades are lines of its story.
  const listed = marks.e || (view === "utility" && index < 0 && marks.g?.length === 1) ? undefined : marks.g;
  const details = (facts?.length ?? 0) + (listed?.length ?? 0) + (marks.e?.length ?? 0) > 0;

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
            {time && <span className="font-mono text-sm tabular-nums text-[var(--text-secondary)] max-sm:hidden">{clock}</span>}
            {!shared && (
              <div className="ml-auto flex items-center gap-2 max-sm:ml-1">
                {teamId && view !== "duels" && (marks.p || marks.w || marks.g) && (
                  <ToBoard teamId={teamId} map={map} side={item.side} name={item.title} marks={marks} players={marks.p ?? moment?.start ?? item.typical?.start ?? []} names={data.names} />
                )}
                <ReplayLink target={target} className="max-sm:hidden" />
              </div>
            )}
          </>
        }
      >
        <div ref={mapRef} className="flex scroll-mt-14 flex-wrap items-baseline @[60rem]/studio:min-h-11 @[60rem]/studio:items-center gap-x-4 gap-y-0.5 border-b border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] sm:px-5">
          <p className="min-w-0 max-w-full max-sm:basis-full sm:flex-1">
            {item.round && (
              <span className="mr-1.5 font-mono" style={{ color: SIDE_VAR[item.side] }}>
                {item.side}
              </span>
            )}
            <span className="text-[15px] font-semibold leading-5 text-[var(--text-primary)]">{item.title}</span>
            {/* The list says the rest; stacked it is far below, so the numbers are here too. */}
            {item.aside && <span className="block leading-4 @[60rem]/studio:hidden">{item.aside}</span>}
            {view === "rounds" && [item.why, ...item.cells].map((x) => x && ` · ${x}`)}
          </p>
          <dl className={cn("flex gap-x-3", watchAll && "@[60rem]/studio:hidden")}>
            {cols.map((c, i) => (
              <div key={c} className="flex items-baseline gap-1">
                <dt>{c}</dt>
                <dd className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {item.cells[i]}
                  {item.notes?.[i] && <span className="ml-1 font-normal text-[var(--text-secondary)]">{item.notes[i]}</span>}
                </dd>
              </div>
            ))}
          </dl>
          {view === "rounds" && data.matches.length > 1 && <span className="ml-auto max-sm:hidden">{data.matches[match].label}</span>}
          {/* Up here on a wide screen, away from the lime of the rounds won. */}
          {watchAll && <WatchAll {...watchAll} className="ml-auto hidden @[60rem]/studio:inline-flex" />}
          {moment && clock && <span className="ml-auto font-mono tabular-nums sm:hidden">{clock}</span>}
        </div>
        <div className="bg-[var(--canvas)]">
          <div className={MAP_FIT} style={mapFit(map)}>
            <PlayMap
              map={map}
              label={`${mapName}: ${item.title}${moment ? `, R${nr}` : ""}`}
              callouts={named}
              crop={crop}
              under={cloud.map((p, i) => {
                const [x, y] = at1024(p[0], p[1]);
                return <circle key={i} cx={x} cy={y} r={6} fill={SIDE_VAR[item.side]} fillOpacity={0.55} />;
              })}
              {...drawn}
              nades={nades}
              spots={spots}
            />
            {picks.length > 0 && <MapPick map={map} crop={crop} marks={picks} onPick={onItem} />}
          </div>
        </div>
        {view === "duels" && <DuelLegend side={item.side} own={own} />}
        <div className={cn("flex flex-wrap items-end gap-x-4 gap-y-3 px-3 py-2.5 sm:flex-nowrap sm:px-5", view === "rounds" && (shared ? "hidden" : "sm:hidden"))}>
          {!shared && <ReplayLink target={target} size="block" className="sm:hidden" />}
          {view !== "rounds" && <Chips data={data} item={item} index={index} typicalName={item.typical && typicalName} onMoment={onMoment} />}
          {watchAll && <WatchAll {...watchAll} className="max-sm:w-full sm:ml-auto @[60rem]/studio:hidden" />}
        </div>
        {/* Last, so the buttons above stay where they are from round to round. */}
        {moment?.note && <p className="whitespace-pre-line px-3 pb-3 text-sm text-[var(--text-secondary)] sm:px-5">{moment.note}</p>}
        {/* Stacked, the list of rounds must not start under twenty lines of the open one. */}
        {view === "rounds" && marks.e && marks.e.length > 0 && (
          <details className="group/story border-t border-[var(--border)] @[60rem]/studio:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-medium text-[var(--text-secondary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none sm:px-5 [&::-webkit-details-marker]:hidden">
              <span className="flex-1">{t(DETAILS_KEY[view])}</span>
              <span className="font-mono tabular-nums">{marks.e.length}</span>
              <ChevronDown aria-hidden className="h-4 w-4 group-open/story:rotate-180" />
            </summary>
            <div className="px-3 pb-3 sm:px-5">
              <Events data={data} item={item} events={marks.e} nades={marks.g ?? []} />
            </div>
          </details>
        )}
      </Panel>
      {details && (
        <Panel id="teammap.details" className={cn("order-2", view === "rounds" && "hidden @[60rem]/studio:flex")} title={t(DETAILS_KEY[view])}>
          <div className="flex flex-col gap-3 px-3 py-3 sm:px-5">
            {listed && listed.length > 0 && <Nades data={data} item={item} nades={listed} />}
            {facts && <Facts facts={facts} />}
            {marks.e && marks.e.length > 0 && <Events data={data} item={item} events={marks.e} nades={marks.g ?? []} />}
          </div>
        </Panel>
      )}
    </>
  );
}

function WatchAll({ href, text, className }: { href: string; text: string; className?: string }) {
  return (
    <Link href={href} className={cn(buttonVariants({ variant: "cta", size: "sm" }), "shrink-0 pointer-coarse:h-11", className)}>
      <ListVideo aria-hidden className="h-4 w-4" />
      {text}
    </Link>
  );
}

/** Whose death a cross is. */
function DuelLegend({ side, own }: { side: "CT" | "T"; own?: boolean }) {
  const t = useT();
  const item = (color: string, mark: string, text: string) => (
    <span className="whitespace-nowrap">
      <b aria-hidden className="mr-1 font-mono" style={{ color }}>
        {mark}
      </b>
      {text}
    </span>
  );
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-0.5 border-t border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-secondary)] sm:px-5">
      {item(SIDE_VAR[side], "×", t(own ? "teamMap.legendOwn" : "teamMap.legendUs"))}
      {item(SIDE_VAR[side === "CT" ? "T" : "CT"], "×", t("teamMap.legendThem"))}
    </p>
  );
}

const pointsOf = (marks?: Marks): Array<readonly [number, number]> => [
  ...(marks?.p ?? []).map((p) => [p[0], p[1]] as const),
  ...(marks?.w ?? []).flatMap((w) => (w.n > 0 ? w.pts : [])),
  ...(marks?.g ?? []).map((g) => g.at),
  ...(marks?.d ?? []).flatMap(([kx, ky, vx, vy]) => [[kx, ky] as const, [vx, vy] as const]),
  ...(marks?.b ? [marks.b] : []),
];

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
    // A tall window has room for every round; on a low one they stay on one line, so the buttons under them are in view.
    <ScrollStrip label={t("teamMap.colRounds")} active={`${item.id}|${index}`} className="-m-1 flex min-w-0 max-w-[calc(100%+0.5rem)] gap-x-5 gap-y-2.5 p-1 [scrollbar-width:none] pointer-fine:[scrollbar-width:thin] [@media(min-width:640px)_and_(min-height:920px)]:flex-wrap">
      {typicalName && (
        <button type="button" onClick={() => onMoment(-1)} aria-pressed={index < 0} className={cn(chip, "shrink-0 self-end border border-[var(--border-hover)] px-2.5 font-sans text-[var(--text-primary)]", index < 0 && current)}>
          {typicalName}
        </button>
      )}
      {[...matches].sort((a, b) => a[0] - b[0]).map(([match, own]) => (
        <div key={match} className="shrink-0">
          <p className="mb-1 truncate text-xs text-[var(--text-secondary)]">{data.matches[match].label}</p>
          <div className="flex gap-1.5 [@media(min-width:640px)_and_(min-height:920px)]:flex-wrap">
            {[...own]
              .sort((a, b) => data.rounds[item.moments[a].r][1] - data.rounds[item.moments[b].r][1])
              .map((i) => {
                const m = item.moments[i];
                const [, nr, won, tag] = data.rounds[m.r];
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onMoment(i)}
                    aria-pressed={i === index}
                    aria-label={[t(won ? "studio.roundWon" : "studio.roundLost", { nr }), tag].filter(Boolean).join(", ")}
                    className={cn(
                      chip,
                      tag && "flex items-center gap-1.5 whitespace-nowrap",
                      "bg-[var(--surface-3)]",
                      won ? "font-semibold text-[var(--accent-2)] shadow-[inset_0_-3px_0_var(--accent-2)]" : "text-[var(--text-secondary)] ring-1 ring-inset ring-[var(--border-hover)]",
                      i === index && current
                    )}
                  >
                    {nr}
                    {tag && <span className="font-sans text-xs font-normal">{tag}</span>}
                  </button>
                );
              })}
          </div>
        </div>
      ))}
      {item.total > item.moments.length && <span className="shrink-0 self-end pb-1.5 font-mono text-xs text-[var(--text-tertiary)]">{t("teamMap.moreRounds", { n: item.total - item.moments.length })}</span>}
    </ScrollStrip>
  );
}

function Facts({ facts }: { facts: NonNullable<ViewItem["facts"]> }) {
  return (
    <div className={cn("grid gap-x-8 gap-y-3", facts.length > 2 ? "grid-cols-2 sm:grid-cols-3" : "sm:grid-cols-2")}>
      {facts.map(({ title, rows }, i) => (
        <div key={i} className={cn(facts.length === 1 && "sm:col-span-2")}>
          {title && <h3 className="mb-1.5 text-xs font-medium text-[var(--text-secondary)]">{title}</h3>}
          <dl className={cn("grid gap-x-6 gap-y-1.5 text-sm", facts.length > 2 ? "grid-cols-1" : "grid-cols-2", facts.length > 1 && "sm:grid-cols-1")}>
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-2">
                <dt className="min-w-0 text-[var(--text-primary)]">{label}</dt>
                <dd className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  );
}

const NADE_KEY = { SMOKE: "playMap.smoke", MOLOTOV: "playMap.molotov", FLASH: "playMap.flash", HE: "playMap.he" } as const;
const nadeKey = (type: string) => NADE_KEY[type as keyof typeof NADE_KEY] ?? "playMap.smoke";

function Nades({ data, item, nades }: { data: ViewData; item: ViewItem; nades: NadeMark[] }) {
  const t = useT();
  // The rounds behind a repeated grenade; one round's own throw needs no number.
  const listed = (xs: Array<[number, number]>, names: string[], share?: string) => counted(xs.map(([i, n]) => [names[i], n]), share ? Number(share.split("/")[0]) : 1, 3);
  return (
    <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      {nades.map((g, i) => (
        <li key={i} className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-5 shrink-0 font-mono font-semibold tabular-nums" style={{ color: NADE_VAR[g.type] }}>
            {nadeBadge(item, nades, i)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[var(--text-primary)]">
              {g.times && `${g.times}× `}
              {t(nadeKey(g.type))} {data.places[g.place]}
            </span>
            <span className="block text-xs text-[var(--text-secondary)]">
              {g.origins.length > 0 && g.origins[0][0] !== g.place && `${t("teamMap.from", { place: listed(g.origins, data.places, g.share) })} · `}
              {listed(g.by, data.names, g.share)}
            </span>
          </span>
          <span className="shrink-0 text-right font-mono text-xs tabular-nums text-[var(--text-secondary)]">
            {g.share && <b className="block text-sm font-semibold leading-5 text-[var(--text-primary)]">{g.share}</b>}
            {g.clock}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The round as it went: one column by the clock, so a nick is never cut and nothing is told out of order. */
function Events({ data, item, events, nades }: { data: ViewData; item: ViewItem; events: EventLine[]; nades: NadeMark[] }) {
  const t = useT();
  const enemy = item.side === "CT" ? "T" : "CT";
  const color = (ours: boolean) => ({ color: SIDE_VAR[ours ? item.side : enemy] });
  return (
    <ol className="grid gap-y-1 text-sm">
      {events.map((e, i) => {
        const g = e[0] === "nade" ? nades[e[2]] : undefined;
        return (
          <li key={i} className="grid grid-cols-[3.75rem_minmax(0,1fr)_auto] items-baseline gap-2">
            <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">{e[1]}</span>
            {e[0] === "kill" ? (
              <>
                <span className="font-medium">
                  {e[2] >= 0 && <span style={color(!e[4])}>{data.names[e[2]]}</span>}
                  <span className="text-[var(--text-tertiary)]"> × </span>
                  <span style={color(!!e[4])}>{data.names[e[3]]}</span>
                </span>
                <span className="text-xs text-[var(--text-secondary)]">{e[5]}</span>
              </>
            ) : e[0] === "plant" ? (
              <span className="col-span-2 font-semibold text-[var(--t-gold)]">{t("teamMap.planted", { site: e[2] })}</span>
            ) : (
              g && (
                <span className="col-span-2 text-[13px] text-[var(--text-secondary)]">
                  <b className="mr-2 font-mono font-semibold tabular-nums" style={{ color: NADE_VAR[g.type] }}>
                    {nadeBadge(item, nades, e[2])}
                  </b>
                  {t(nadeKey(g.type))} {data.places[g.place]} · {data.names[g.by[0][0]]}
                </span>
              )
            )}
          </li>
        );
      })}
    </ol>
  );
}
