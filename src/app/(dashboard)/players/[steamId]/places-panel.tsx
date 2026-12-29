"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";
import { Panel, replayHref } from "@/components/studio";
import { InfoPopover, LazyDetails } from "@/components/ui";
import { placeLabels, type Place, type PlaceBalance, type PlaceMoment } from "@/lib/findings/player-places";
import { useT } from "@/lib/i18n/client";
import type { RadarCrop } from "@/lib/studio/radar-crop";
import { cn } from "@/lib/utils/cn";

export interface PlacesMapEntry {
  map: string;
  name: string;
  /** Wins and losses, "3:1". */
  record: string;
  /** Kills and deaths of the listed duels, "20:16". */
  duels: string;
  rating: string;
  kd: string;
  adr: string;
  matches: number;
  won: string;
  mark: "best" | "worst" | null;
  radar: string | null;
  crop: RadarCrop;
  balance: PlaceBalance;
}

/** The replay opens this many ticks before a kill or a death (3 s). */
const REPLAY_LEAD = 3 * 64;
/** Labels on one radar; more would only cover it. */
const LABELS = 10;
/** A zoomed-in place shows at least this much of the radar, pixels. */
const ZOOM_MIN = 300;

const FOCUS = "focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]";
const sideColor = (side: Place["side"]) => (side === "CT" ? "var(--ct-blue)" : side === "T" ? "var(--t-gold)" : "var(--text-tertiary)");
/** The verdict compares with their own average; it is coloured only when the balance says the same. */
const verdictColor = (p: Place) =>
  p.verdict === "good" && p.kills > p.deaths ? "text-[var(--good)]" : p.verdict === "bad" && p.deaths > p.kills ? "text-[var(--mistake)]" : "text-[var(--text-primary)]";
const momentKey = (m: PlaceMoment) => `${m.match}-${m.tick}-${m.kill}`;

/**
 * The picked map with the player's balance of duels at every place. A place,
 * picked on the radar or in the list, zooms in on its kills and deaths, each a
 * click from the replay.
 */
export function PlacesPanel({
  maps,
  dates,
  steamId,
  full = false,
  start,
  side = null,
}: {
  maps: PlacesMapEntry[];
  /** "21.12" per match, shown when a map has several. */
  dates: Record<string, string>;
  steamId: string;
  /** The maps tab: a table of maps on top and every place. */
  full?: boolean;
  /** The map it opens on; the first one without it. */
  start?: string;
  /** The side the screen talks about: its places come first, the other one's are dimmed. */
  side?: "CT" | "T" | null;
}) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState(start && maps.some((m) => m.map === start) ? start : maps[0].map);
  const [open, setOpen] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const map = maps.find((m) => m.map === picked) ?? maps[0];
  const { rest, unnamed } = map.balance;
  const own = (list: Place[]) => (side ? [...list].sort((a, b) => Number(b.side === side) - Number(a.side === side)) : list);
  const [plus, minus, even] = [own(map.balance.plus), own(map.balance.minus), own(map.balance.even)];
  const named = [...plus, ...minus, ...even];
  // The rest of a side closes the list its own balance belongs to.
  const restOf = (sign: number) => own(rest.filter((p) => Math.sign(p.kills - p.deaths) === sign));
  const groups = unnamed ? [unnamed] : [];
  const place = [...named, ...rest, ...groups].find((p) => p.key === open) ?? null;
  const scale = Math.max(1, ...named.flatMap((p) => [p.kills, p.deaths]));
  const pick = (key: string | null) => {
    setOpen(key);
    setHovered(null);
    // On a phone the list is below the radar that answers it.
    if (key) frame.current?.scrollIntoView({ block: "nearest" });
  };
  const lists: Array<[title: string, rows: Place[], rest: Place[]]> = [
    [t("raport.gracz.minus"), minus, restOf(-1)],
    [t("raport.gracz.plus"), plus, restOf(1)],
    [t("raport.gracz.even"), even, restOf(0)],
  ];
  const row = (p: Place) => <PlaceRow key={p.key} place={p} scale={scale} dim={side != null && p.side !== side} spell={side != null && p.side === side} active={hovered === p.key} onHover={setHovered} onPick={pick} />;

  return (
    <Panel
      id={full ? "gracz.miejsca" : "gracz.mapy"}
      title={t("raport.gracz.places")}
      summary={`${map.name} ${full ? map.rating : map.duels}`}
      actions={
        <span className="ml-auto flex items-center gap-4">
          {full && (
            <Link href={`/callouts?map=${map.map}`} className="inline-flex min-h-11 items-center text-[13px] text-[var(--accent-hover)] hover:underline">
              {t("raport.gracz.positionMap")}
            </Link>
          )}
          <InfoPopover label={t("raport.wspolne.info")}>{t("raport.gracz.positionsInfo")}</InfoPopover>
        </span>
      }
    >
      <div className="@container/places min-w-0">
        {maps.length > 1 && <MapPicker maps={maps} picked={map.map} full={full} onPick={(m) => (setPicked(m), pick(null))} />}
        <div className="grid grid-cols-1 @3xl/places:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
          <div ref={frame} className="grid min-w-0 scroll-mt-16 place-items-center bg-[var(--canvas)] p-2 @3xl/places:p-4">
            {map.radar && <PlacesRadar side={side} map={map} place={place} places={named} steamId={steamId} hovered={hovered} onHover={setHovered} onPick={pick} />}
          </div>
          <div className="flex min-w-0 flex-col border-[var(--border)] px-3 pb-3 pt-2 @max-3xl/places:border-t sm:px-5 @3xl/places:border-l">
            {place ? (
              <Moments place={place} dates={map.matches > 1 ? dates : null} steamId={steamId} hovered={hovered} onHover={setHovered} onBack={() => pick(null)} />
            ) : named.length + rest.length + groups.length === 0 ? (
              <p className="py-2 text-[13px] text-[var(--text-tertiary)]">{t("raport.gracz.noDuels")}</p>
            ) : (
              <>
                {named.length > 0 && (
                  <div className="flex h-7 items-center justify-end gap-4 text-[13px] text-[var(--text-secondary)]">
                    <span className="flex items-center gap-1.5"><i className="h-2 w-3 rounded-sm bg-[var(--text-primary)]" />{t("raport.gracz.killed")}</span>
                    <span className="flex items-center gap-1.5"><i className="h-2 w-3 rounded-sm bg-[var(--text-disabled)]" />{t("raport.gracz.died")}</span>
                  </div>
                )}
                {named.length === 0 && <p className="py-2 text-[13px] text-[var(--text-tertiary)]">{t("raport.gracz.noPlaces")}</p>}
                {lists.map(([title, rows, others]) => {
                  if (rows.length + others.length === 0) return null;
                  const long = rows.length > 8;
                  return (
                    <section key={title} aria-label={title} className="pb-2">
                      <h3 className="pb-1 font-display text-sm font-semibold text-[var(--text-secondary)]">{title}</h3>
                      <ul>{(long ? rows.slice(0, 6) : rows).map(row)}</ul>
                      {long && (
                        <LazyDetails
                          summary={
                            <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                              {t("raport.gracz.morePlaces")} <span className="font-mono">{rows.length - 6}</span>
                            </summary>
                          }
                        >
                          <ul>{rows.slice(6).map(row)}</ul>
                        </LazyDetails>
                      )}
                      {others.length > 0 && <ul>{others.map(row)}</ul>}
                    </section>
                  );
                })}
                {groups.length > 0 && <ul className="border-t border-[var(--border)] pt-1">{groups.map(row)}</ul>}
              </>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}

/** Maps as one row of choices; the tab adds the rest of their numbers. */
function MapPicker({ maps, picked, full, onPick }: { maps: PlacesMapEntry[]; picked: string; full: boolean; onPick: (map: string) => void }) {
  const t = useT();
  const mark = (m: PlacesMapEntry) =>
    m.mark && (
      <span title={t(`raport.gracz.${m.mark}`)} className={cn("ml-1.5 text-xs", m.mark === "best" ? "text-[var(--good)]" : "text-[var(--text-tertiary)]")}>
        <span aria-hidden>{m.mark === "best" ? "▲" : "▼"}</span>
        <span className="sr-only">{t(`raport.gracz.${m.mark}`)}</span>
      </span>
    );
  if (full) {
    const cell = "px-2 text-right font-mono tabular-nums sm:px-4";
    return (
      <table className="w-full border-b border-[var(--border)] text-sm">
        <thead>
          <tr className="h-9 text-xs text-[var(--text-tertiary)] [&>th]:font-normal">
            <th scope="col" className="pl-3 text-left sm:pl-5">{t("raport.gracz.map")}</th>
            <th scope="col" className={cn(cell, "font-sans max-sm:hidden")}>{t("raport.gracz.matches")}</th>
            <th scope="col" className={cn(cell, "font-sans")}><span title={t("raport.gracz.recordTitle")}>{t("raport.gracz.record")}</span></th>
            <th scope="col" className={cn(cell, "font-sans max-sm:hidden")}>{t("raport.gracz.won")}</th>
            <th scope="col" className={cn(cell, "font-sans")}>K/D</th>
            <th scope="col" className={cn(cell, "font-sans")}>ADR</th>
            <th scope="col" className={cn(cell, "pr-3 font-sans sm:pr-5")}>{t("raport.gracz.rating")}</th>
          </tr>
        </thead>
        <tbody>
          {maps.map((m) => (
            <tr key={m.map} onClick={() => onPick(m.map)} className={cn("h-11 cursor-pointer border-t border-[var(--border)] hover:bg-[var(--surface-2)]", m.map === picked && "bg-[var(--surface-3)]")}>
              <td className="pl-1 sm:pl-3">
                <button type="button" aria-pressed={m.map === picked} className={cn("flex h-11 items-center rounded-lg px-2 font-semibold", FOCUS)}>
                  {m.name}
                  {mark(m)}
                </button>
              </td>
              <td className={cn(cell, "text-[var(--text-secondary)] max-sm:hidden")}>{m.matches}</td>
              <td className={cn(cell, "text-[var(--text-secondary)]")}>{m.record}</td>
              <td className={cn(cell, "text-[var(--text-secondary)] max-sm:hidden")}>{m.won}</td>
              <td className={cell}>{m.kd}</td>
              <td className={cell}>{m.adr}</td>
              <td className={cn(cell, "pr-3 text-[15px] font-semibold sm:pr-5")}>{m.rating}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <div className="grid grid-cols-2 border-b border-[var(--border)] @xl/places:grid-flow-col @xl/places:auto-cols-fr @xl/places:grid-cols-none">
      {maps.map((m) => (
        <button
          key={m.map}
          type="button"
          aria-pressed={m.map === picked}
          onClick={() => onPick(m.map)}
          className={cn(
            "flex min-h-12 min-w-0 items-center justify-between gap-2 border-b-2 border-transparent px-3 text-left text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--surface-2)] aria-pressed:text-[var(--text-primary)] sm:px-5",
            maps.length > 4 ? "@xl/places:flex-col @xl/places:items-start @xl/places:justify-center @xl/places:gap-0 @xl/places:py-1.5" : "@4xl/places:justify-start @4xl/places:gap-4",
            FOCUS
          )}
        >
          <span className="max-w-full truncate font-semibold">
            {m.name}
            {mark(m)}
          </span>
          {/* What the list below adds up to; rating and record are on the maps tab. */}
          <span title={`${t("raport.gracz.killed")} : ${t("raport.gracz.died")}`} className="font-mono text-[15px] font-semibold tabular-nums">{m.duels}</span>
        </button>
      ))}
    </div>
  );
}

function SideTag({ side }: { side: Place["side"] }) {
  return (
    <span className="w-6 shrink-0 font-mono text-[13px] font-bold" style={{ color: sideColor(side) }}>
      {side}
    </span>
  );
}

const nameOf = (p: Place, t: ReturnType<typeof useT>) => p.place ?? t(p.key === "unnamed" ? "raport.gracz.unnamed" : "raport.gracz.otherPlaces");

/** Kills to the left, deaths to the right of one middle line, in the order of the numbers. */
function PlaceRow({ place: p, scale, dim, spell, active, onHover, onPick }: { place: Place; scale: number; dim: boolean; /** Name the places of a group. */ spell: boolean; active: boolean; onHover: (key: string | null) => void; onPick: (key: string) => void }) {
  const t = useT();
  const group = p.place == null;
  const parts = spell && p.parts?.map((x) => `${x.place} ${x.kills}:${x.deaths}`).join(", ");
  return (
    <li>
      <button
        type="button"
        onClick={() => onPick(p.key)}
        onPointerEnter={() => onHover(p.key)}
        onPointerLeave={() => onHover(null)}
        aria-label={`${nameOf(p, t)} ${p.side ?? ""} ${p.kills}:${p.deaths}`}
        className={cn("-mx-2 flex h-11 w-[calc(100%+16px)] items-center gap-2 rounded-lg px-2 text-left text-sm @3xl/places:h-9", active && "bg-[var(--surface-3)]", dim && !active && "opacity-80", FOCUS)}
      >
        {p.side && <SideTag side={p.side} />}
        <span className={cn("min-w-0 flex-1 truncate", group && !parts ? "text-[var(--text-secondary)]" : "font-medium")} title={parts || undefined}>{parts || nameOf(p, t)}</span>
        {/* A group adds up many places: next to a single one its bar would only mislead. */}
        {!group && (
          <span aria-hidden className="grid w-[92px] shrink-0 grid-cols-2 gap-0.5 @xl/places:w-[180px] @3xl/places:w-[170px]">
            <span className="flex justify-end"><i className="h-2.5 rounded-l-sm bg-[var(--text-primary)]" style={{ width: `${(p.kills / scale) * 100}%` }} /></span>
            <span className="flex"><i className="h-2.5 rounded-r-sm bg-[var(--text-disabled)]" style={{ width: `${(p.deaths / scale) * 100}%` }} /></span>
          </span>
        )}
        <span className={cn("w-12 shrink-0 text-right font-mono text-[15px] font-semibold tabular-nums", group && !parts ? "text-[var(--text-secondary)]" : verdictColor(p))}>
          {p.kills}:{p.deaths}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
      </button>
    </li>
  );
}

function Moments({ place, dates, steamId, hovered, onHover, onBack }: { place: Place; dates: Record<string, string> | null; steamId: string; hovered: string | null; onHover: (key: string | null) => void; onBack: () => void }) {
  const t = useT();
  const hidden = place.kills + place.deaths - place.moments.length;
  return (
    <>
      <div className="flex min-h-12 items-center gap-2 border-b border-[var(--border)]">
        <button type="button" onClick={onBack} aria-label={t("raport.gracz.allPlaces")} title={t("raport.gracz.allPlaces")} className={cn("-ml-2 grid h-11 w-9 shrink-0 place-items-center rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)]", FOCUS)}>
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        {place.side && <SideTag side={place.side} />}
        <h3 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{nameOf(place, t)}</h3>
        <span className={cn("font-mono text-2xl font-semibold tabular-nums", verdictColor(place))}>
          {place.kills}:{place.deaths}
        </span>
      </div>
      <ul>
        {place.moments.map((m) => (
          <li key={momentKey(m)}>
            <Link
              href={replayHref({ matchId: m.match, round: m.round, tick: m.tick - REPLAY_LEAD, player: steamId })}
              onPointerEnter={() => onHover(momentKey(m))}
              onPointerLeave={() => onHover(null)}
              aria-label={t(m.kill ? "raport.gracz.spotKill" : "raport.gracz.spotDeath", { n: m.round, name: m.other })}
              className={cn("group/m -mx-2 flex h-11 items-center gap-2.5 rounded-lg px-2 text-sm @3xl/places:h-9", hovered === momentKey(m) && "bg-[var(--surface-3)]", FOCUS)}
            >
              <MomentMark kill={m.kill} />
              <span className="w-8 shrink-0 font-mono text-[13px] font-semibold tabular-nums">R{m.round}</span>
              {dates && <span className="w-10 shrink-0 font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{dates[m.match]}</span>}
              <span className="min-w-0 flex-1 truncate text-[var(--text-secondary)]">{m.other}</span>
              <span className="shrink-0 text-[13px] text-[var(--text-secondary)]">
                {m.weapon}
                {m.hs && <span className="ml-1.5 font-mono text-xs text-[var(--text-tertiary)]">HS</span>}
              </span>
              <Play className="h-3.5 w-3.5 shrink-0 fill-current text-[var(--accent-hover)]" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <p className="pt-2 text-[13px] text-[var(--text-tertiary)]">
          {t("raport.gracz.older")} <span className="font-mono">{hidden}</span>
        </p>
      )}
    </>
  );
}

const MomentMark = ({ kill }: { kill: boolean }) =>
  kill ? (
    <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--good)]" />
  ) : (
    <svg viewBox="0 0 10 10" aria-hidden className="h-2.5 w-2.5 shrink-0 text-[var(--text-secondary)]">
      <path d="M1 1l8 8M9 1L1 9" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" />
    </svg>
  );

/** The part of the radar around a place, in the picture's own proportions. */
function zoomOn(place: Place, crop: RadarCrop): RadarCrop {
  const [xs, ys] = [place.moments.map((m) => m.x), place.moments.map((m) => m.y)];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.min(crop.w, Math.max(ZOOM_MIN, (x1 - x0) * 1.5, ((y1 - y0) * 1.5 * crop.w) / crop.h));
  const h = (w * crop.h) / crop.w;
  const within = (v: number, from: number, size: number, part: number) => Math.min(Math.max(v - part / 2, from), from + size - part);
  return { x: within((x0 + x1) / 2, crop.x, crop.w, w), y: within((y0 + y1) / 2, crop.y, crop.h, h), w, h };
}

function PlacesRadar({ side, map, place, places, steamId, hovered, onHover, onPick }: { side: "CT" | "T" | null; map: PlacesMapEntry; place: Place | null; places: Place[]; steamId: string; hovered: string | null; onHover: (key: string | null) => void; onPick: (key: string) => void }) {
  const t = useT();
  const view = place ? zoomOn(place, map.crop) : map.crop;
  const labelled = [...places].sort((a, b) => Number(b.side === side) - Number(a.side === side) || b.kills + b.deaths - (a.kills + a.deaths)).slice(0, LABELS);
  /** Radar pixels a dot takes: the same size on screen however close the view is. */
  const dot = view.w / 60;
  return (
    <div
      role="group"
      aria-label={t("raport.gracz.spots", { map: map.name })}
      className="relative w-full max-w-[calc(460px*var(--ratio))] overflow-hidden rounded-md"
      style={{ aspectRatio: `${map.crop.w} / ${map.crop.h}`, "--ratio": (map.crop.w / map.crop.h).toFixed(4) } as React.CSSProperties}
    >
      <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} className="absolute inset-0 h-full w-full">
        <image href={map.radar ?? undefined} width={1024} height={1024} />
        {place?.moments.map((m) => {
          const on = hovered === momentKey(m);
          return (
            // The same moments are links in the list next to it, so these are not tab stops.
            <Link key={momentKey(m)} href={replayHref({ matchId: m.match, round: m.round, tick: m.tick - REPLAY_LEAD, player: steamId })} tabIndex={-1} onPointerEnter={() => onHover(momentKey(m))} onPointerLeave={() => onHover(null)} className="outline-none">
              <title>{`R${m.round} ${m.other}`}</title>
              <circle cx={m.x} cy={m.y} r={dot * 1.8} fill="transparent" />
              {m.kill ? (
                <circle cx={m.x} cy={m.y} r={on ? dot * 1.4 : dot} fill="var(--good)" stroke={on ? "var(--text-primary)" : "var(--canvas)"} strokeWidth={dot * 0.3} />
              ) : (
                <path
                  d={`M${m.x - dot * 0.8} ${m.y - dot * 0.8}l${dot * 1.6} ${dot * 1.6}m0 ${-dot * 1.6}l${-dot * 1.6} ${dot * 1.6}`}
                  stroke={on ? "var(--text-primary)" : "var(--text-secondary)"}
                  strokeWidth={dot * (on ? 0.8 : 0.55)}
                  strokeLinecap="round"
                />
              )}
            </Link>
          );
        })}
      </svg>
      {!place && (
        <>
          {/* A phone has room for the names of one side only: the other one's places stay dots. */}
          <Labels side={side} places={side ? labelled.filter((p) => p.side === side) : labelled} dots={side ? labelled.filter((p) => p.side !== side) : []} crop={map.crop} width={310} names={side != null} className="@lg/places:hidden" hovered={hovered} onHover={onHover} onPick={onPick} />
          {/* The radar is narrower again once the list stands next to it. */}
          <Labels side={side} places={labelled} crop={map.crop} width={370} names className="hidden @3xl/places:block @[60rem]/places:hidden" hovered={hovered} onHover={onHover} onPick={onPick} />
          <Labels side={side} places={labelled} crop={map.crop} width={480} names className="hidden @lg/places:block @3xl/places:hidden @[60rem]/places:block" hovered={hovered} onHover={onHover} onPick={onPick} />
        </>
      )}
    </div>
  );
}

const NO_PLACES: Place[] = [];
const LABEL_H = 24;
/** What a label needs: its text at 12 px (names 6.4 px a letter, digits 7.3) and the padding. */
const labelWidth = (p: Place, names: boolean) => (names ? (p.place ?? "").length * 6.6 + 6 : 0) + `${p.kills}:${p.deaths}`.length * 7.4 + 22;

/** Every place's balance on the radar, off its dot and tied to it by a line. `width` = the picture the layout is made for. */
function Labels({ side, places, dots = NO_PLACES, crop, width, names, className, hovered, onHover, onPick }: { side: "CT" | "T" | null; places: Place[]; /** Shown without a label. */ dots?: Place[]; crop: RadarCrop; width: number; names: boolean; className: string; hovered: string | null; onHover: (key: string | null) => void; onPick: (key: string) => void }) {
  const w = Math.min(width, (460 * crop.w) / crop.h);
  const h = (w * crop.h) / crop.w;
  // The keys stand for the places: hovering must not lay the labels out again.
  const layout = [...places, ...dots].map((p) => `${p.key}|${p.at.x}|${p.at.y}`).join();
  const { spots, at } = useMemo(() => {
    const spots = [...places, ...dots].map((p, i) => ({ x: ((p.at.x - crop.x) * w) / crop.w, y: ((p.at.y - crop.y) * w) / crop.w, w: i < places.length ? labelWidth(p, names) : 0, h: i < places.length ? LABEL_H : 0 }));
    return { spots, at: placeLabels(spots, w, h) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, w, h, names]);
  return (
    <div className={cn("absolute inset-0", className)}>
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden className="absolute inset-0 h-full w-full">
        {spots.slice(places.length).map((s, i) => (
          <circle key={dots[i].key} cx={s.x} cy={s.y} r={3.5} fill={sideColor(dots[i].side)} stroke="var(--canvas)" opacity={0.6} />
        ))}
        {spots.slice(0, places.length).map((s, i) => (
          <g key={places[i].key} opacity={(hovered ? hovered !== places[i].key : side && places[i].side !== side) ? 0.35 : 1}>
            <path d={`M${s.x} ${s.y}L${at[i].x} ${at[i].y}`} stroke="var(--text-tertiary)" strokeWidth={1} />
            <circle cx={s.x} cy={s.y} r={3.5} fill={sideColor(places[i].side)} stroke="var(--canvas)" />
          </g>
        ))}
      </svg>
      {places.map((p, i) => (
        <button
          key={p.key}
          type="button"
          // The list next to it holds the same places for the keyboard.
          tabIndex={-1}
          onClick={() => onPick(p.key)}
          onPointerEnter={() => onHover(p.key)}
          onPointerLeave={() => onHover(null)}
          className={cn(
            "absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded border bg-[var(--surface-1)] px-1.5 text-xs font-medium leading-none transition-opacity duration-150 after:absolute after:-inset-1.5",
            hovered ? hovered !== p.key && "opacity-40" : side && p.side !== side && "border-[var(--border-hover)]! text-[var(--text-secondary)] [&>b]:text-[var(--text-secondary)]!",
            side && p.side === side && "z-[1]",
            hovered === p.key && "z-10 bg-[var(--surface-4)]"
          )}
          style={{ left: `${(at[i].x / w) * 100}%`, top: `${(at[i].y / h) * 100}%`, height: LABEL_H, borderColor: sideColor(p.side) }}
        >
          {names && p.place}
          <b className={cn("font-mono font-bold tabular-nums", verdictColor(p))}>
            {p.kills}:{p.deaths}
          </b>
        </button>
      ))}
    </div>
  );
}
