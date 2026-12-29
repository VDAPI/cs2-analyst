"use client";

import { Suspense, use, useState } from "react";
import Link from "next/link";
import { Bomb, ChevronLeft, ChevronRight, ChevronUp, Play } from "lucide-react";
import { ReplayLink } from "@/components/studio";
import { Button } from "@/components/ui";
import { fmtRoundTime } from "@/lib/findings/clock";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Actor, RoundEvent, RoundView } from "@/lib/match/overview";
import type { RoundMapView } from "@/lib/match/round-map";
import { momentReplayPath } from "@/lib/sharing/share";
import { BUY_TYPE_LABELS, type BuyTypeKey } from "@/lib/utils/buyType";
import { cn } from "@/lib/utils/cn";
import { weaponDisplayName } from "@/lib/utils/formatters";
import { otherSide, type Side } from "@/lib/utils/sideSplit";
import { RoundMap, type KillEvent, type MapKill } from "./round-map-view";

/** Seconds of the replay before a moment opened from the list. */
const LEAD_S = 3;

export const buyLabel = (buy: string) => BUY_TYPE_LABELS[buy as BuyTypeKey] ?? BUY_TYPE_LABELS.UNKNOWN;

/** What needs the findings, so it arrives after the page. */
export interface RoundExtras {
  /** Tick each round went live; a round missing here shows no clock. */
  liveStarts: Record<number, number>;
  /** The viewer's costly situations per round. */
  situations: Record<number, { key: string; href: string; name: string; tick: number }[]>;
}

const NO_EXTRAS: RoundExtras = { liveStarts: {}, situations: {} };

interface Props {
  matchId: string;
  round: RoundView;
  /** Score after the round. */
  score: [number, number];
  /** Null without kills or a radar. */
  map: RoundMapView | null;
  radarImage: string | null;
  floorLabel: { x: number; y: number } | null;
  names: [string, string];
  /** The left team is the viewer's: "won" and "lost" instead of the winner's name. */
  ours: boolean;
  viewerId: string | null;
  tickRate: number;
  replayRounds: number[];
  extras: Promise<RoundExtras>;
  prev: number | null;
  next: number | null;
  onOpen: (round: number | null) => void;
}

/** One round: result, its best plays, buys, every kill in the list and on the map (each opens the replay), my costly situations. */
export function RoundPanel({ extras, ...props }: Props) {
  const { round: r, score, matchId, names, ours, viewerId, replayRounds, prev, next, onOpen } = props;
  const t = useT();
  // Whose kills stand out: the player of a play picked in the header. Belongs to one round.
  const [picked, setPicked] = useState<{ round: number; steamId: string } | null>(null);
  const player = picked?.round === r.number ? picked.steamId : null;

  return (
    <section aria-label={t("raport.mecz.round", { n: r.number })} className="border-t border-[var(--border)]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1 max-md:pb-2 md:gap-x-4 sm:px-5 md:min-h-11">
        <div className="flex items-center">
          <Button variant="ghost" size="icon" className="-ml-2 px-0 disabled:bg-transparent disabled:opacity-30" disabled={prev == null} aria-label={t("raport.mecz.prev")} onClick={() => onOpen(prev)}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </Button>
          <h3 className="min-w-20 whitespace-nowrap text-center font-display text-base font-semibold" aria-live="polite">
            {t("raport.mecz.round", { n: r.number })}
          </h3>
          <Button variant="ghost" size="icon" className="px-0 disabled:bg-transparent disabled:opacity-30" disabled={next == null} aria-label={t("raport.mecz.next")} onClick={() => onOpen(next)}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </Button>
        </div>
        {/* On a phone the arrows and the replay take the first line, the result and the plays the next one. */}
        <span aria-hidden className="order-1 w-full md:hidden" />
        <p className="flex min-w-0 items-baseline gap-2.5 whitespace-nowrap text-[13px] leading-5 text-[var(--text-secondary)] max-md:order-1">
          <b className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">{score.join(":")}</b>
          <span className="truncate">
            <b className={cn("font-semibold", ours && r.won ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
              {ours ? t(`raport.mecz.result.${r.won ? "W" : "L"}`) : names[r.won ? 0 : 1]}
            </b>
            {" · "}
            {t(`raport.mecz.end.${r.end ?? "none"}`)}
          </span>
        </p>

        {r.marks.length > 0 && (
          <ul className="flex min-w-0 flex-wrap gap-1.5 text-[13px] max-md:order-2 max-md:max-w-full max-md:flex-nowrap">
            {[...new Set(r.marks.map((m) => m.steamId))].map((id) => {
              const own = r.marks.filter((m) => m.steamId === id).sort((a, b) => Number(a.won != null) - Number(b.won != null));
              const clutch = own.find((m) => m.won != null);
              const on = player === id;
              return (
                <li key={id} className="min-w-0 max-md:shrink">
                  <button
                    type="button"
                    aria-pressed={on}
                    title={t("raport.mecz.showKills")}
                    onClick={() => setPicked(on ? null : { round: r.number, steamId: id })}
                    className="relative flex min-w-0 max-w-full items-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--surface-2)] px-2 leading-7 transition-colors after:absolute after:-inset-y-2 after:inset-x-0 hover:bg-[var(--surface-3)] focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none aria-pressed:bg-[var(--accent-muted)] aria-pressed:shadow-[inset_0_0_0_1px_var(--accent)]"
                  >
                    {own.map((m) => (
                      <b key={m.label} className="font-mono font-semibold">
                        {m.label}
                      </b>
                    ))}
                    <span className={cn("truncate", own[0].me ? "font-semibold" : "text-[var(--text-secondary)]")}>{own[0].name}</span>
                    {clutch && (
                      <span className={clutch.won && !(ours && !clutch.own) ? "text-[var(--good)]" : "text-[var(--text-tertiary)]"}>
                        {t(clutch.won ? "raport.mecz.clutchWon" : "raport.mecz.clutchLost")}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="ml-auto flex items-center gap-1 md:gap-2">
          {replayRounds.includes(r.number) && (
            <ReplayLink target={{ matchId, round: r.number, player: viewerId ?? undefined }} />
          )}
          <Button variant="ghost" size="sm" className="px-2 max-md:min-w-11" aria-label={t("raport.mecz.collapse")} onClick={() => onOpen(null)}>
            <ChevronUp className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>

      <Suspense fallback={<RoundBody {...props} player={player} extras={NO_EXTRAS} loading />}>
        <LoadedBody {...props} player={player} extras={extras} />
      </Suspense>
    </section>
  );
}

type BodyProps = Omit<Props, "extras" | "prev" | "next" | "onOpen" | "score"> & { player: string | null; extras: RoundExtras; loading?: boolean };

function LoadedBody({ extras, ...props }: Omit<BodyProps, "extras"> & { extras: Promise<RoundExtras> }) {
  return <RoundBody {...props} extras={use(extras)} />;
}

function RoundBody({ matchId, round: r, map, radarImage, floorLabel, names, viewerId, tickRate, replayRounds, player, extras, loading }: BodyProps) {
  const t = useT();
  const locale = useLocale();
  const [pointed, setPointed] = useState<{ round: number; nr: number } | null>(null);
  const start = extras.liveStarts[r.number];
  const seconds = (tick: number) => (tick - start) / tickRate;
  const clock = (tick: number) =>
    start == null ? "" : fmtRoundTime(seconds(tick), r.plantTick == null ? null : seconds(r.plantTick));
  const situations = extras.situations[r.number] ?? [];
  const hasReplay = replayRounds.includes(r.number);
  const money = (n: number) => t("raport.mecz.money", { n: n.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { useGrouping: "always" }) });
  const hrefOf = (e: RoundEvent) => {
    if (!hasReplay) return null;
    const watched = e.kind === "kill" ? (e.victim.steamId === viewerId ? viewerId : e.attacker?.steamId ?? e.victim.steamId) : e.player?.steamId;
    return momentReplayPath(matchId, { round: r.number, tick: Math.max(0, e.tick - LEAD_S * tickRate), player: watched });
  };

  const kills = r.events.filter((e): e is KillEvent => e.kind === "kill");
  // A player dies once a round, so the victim ties the list to the map.
  const spots = new Map(map?.kills.map((k) => [k.victimSteamId, k]));
  const mapKills = kills.flatMap((e): MapKill[] => {
    const spot = spots.get(e.victim.steamId);
    return spot ? [{ ...spot, event: e, href: hrefOf(e) }] : [];
  });
  const lit =
    pointed?.round === r.number
      ? new Set([pointed.nr])
      : player
        ? new Set(mapKills.filter((k) => k.event.attacker?.steamId === player && !k.event.teamKill).map((k) => k.nr))
        : null;
  const point = (nr: number | null) => setPointed(nr == null ? null : { round: r.number, nr });

  if (r.events.length === 0)
    return <p className="px-3 py-3 text-[13px] text-[var(--text-tertiary)] sm:px-5">{t(r.end ? "raport.mecz.quiet" : "raport.mecz.empty")}</p>;

  return (
    <div className="grid border-t border-[var(--border)] @[45rem]/studio:grid-cols-[minmax(0,1fr)_320px] @[60rem]/studio:grid-cols-[minmax(0,1fr)_430px]">
      <div className="flex min-w-0 flex-col">
        {r.own.equip + r.opp.equip > 0 && (
          <dl className="flex flex-wrap justify-between gap-x-3 border-b border-[var(--divider)] px-3 py-1 text-xs sm:justify-start sm:gap-x-6 sm:text-[13px] leading-6 sm:px-5">
            {([r.own, r.opp] as const).map((x, i) => (
              <div key={i} className="flex items-baseline gap-1.5 whitespace-nowrap sm:gap-2">
                <dt className={cn("font-medium", (i === 0 ? r.side : otherSide(r.side)) === "CT" ? "text-[var(--ct-blue)]" : "text-[var(--t-gold)]")}>
                  {names[i]}
                </dt>
                <dd className="font-mono tabular-nums">{money(x.equip)}</dd>
                <dd className="text-[var(--text-secondary)]">{buyLabel(x.buy)}</dd>
              </div>
            ))}
          </dl>
        )}
        <ol aria-label={t("raport.mecz.events")} className="py-1">
          {r.events.map((e, i) => {
            const nr = e.kind === "kill" ? spots.get(e.victim.steamId)?.nr ?? null : null;
            const href = hrefOf(e);
            const on = nr != null && lit?.has(nr);
            const cls = cn(
              "relative grid min-h-11 grid-cols-[18px_52px_minmax(0,1fr)_14px] items-center gap-x-1.5 px-3 md:grid-cols-[22px_54px_minmax(0,1fr)_14px] md:gap-x-2 text-[13px] transition-colors sm:px-5 md:min-h-6 pointer-coarse:min-h-11",
              on && "bg-[var(--surface-3)]"
            );
            const row = <EventRow event={e} nr={nr} clock={e.late ? t("raport.mecz.late") : clock(e.tick)} viewerId={viewerId} />;
            const pointing = nr != null && { onPointerEnter: () => point(nr), onPointerLeave: () => point(null) };
            return (
              <li key={i} {...pointing}>
                {href ? (
                  <Link
                    prefetch={false}
                    href={href}
                    title={t("raport.mecz.fromHere")}
                    onFocus={() => point(nr)}
                    onBlur={() => point(null)}
                    className={cn(cls, "group hover:bg-[var(--surface-3)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none")}
                  >
                    {row}
                    <Play className="h-3 w-3 text-[var(--text-tertiary)] group-hover:text-[var(--accent)] group-focus-visible:text-[var(--accent)]" aria-hidden />
                  </Link>
                ) : (
                  <div className={cls}>{row}</div>
                )}
              </li>
            );
          })}
        </ol>
        {viewerId && (
          <div className="mt-auto flex flex-wrap items-center gap-x-3 border-t border-[var(--divider)] px-3 py-1 text-[13px] leading-6 sm:px-5">
            <h4 className="text-[var(--text-tertiary)]">{t("raport.mecz.mySituations")}</h4>
            {situations.length === 0 ? (
              <p className="text-[var(--text-secondary)]">{loading ? "…" : t("raport.mecz.noSituations")}</p>
            ) : (
              situations.map((s) => (
                <Link
                  key={s.key}
                  prefetch={false}
                  href={s.href}
                  className="group flex items-center gap-1.5 rounded font-medium hover:text-[var(--accent-hover)] focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11"
                >
                  <span className="font-mono text-xs tabular-nums text-[var(--mistake)]">{clock(s.tick)}</span>
                  {s.name}
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] group-hover:text-[var(--accent)]" aria-hidden />
                </Link>
              ))
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 order-first @[45rem]/studio:order-none @[45rem]/studio:border-l @[45rem]/studio:border-[var(--border)]">
        {map && radarImage ? (
          // Beside a long list the map stays in view.
          <div className="sticky top-0">
            <RoundMap
              view={map}
              kills={mapKills}
              radarImage={radarImage}
              floorLabel={floorLabel}
              lit={lit}
              onPoint={point}
              label={t("raport.mecz.mapLabel", { n: r.number })}
            />
          </div>
        ) : (
          <p className="p-6 text-center text-[13px] text-[var(--text-secondary)]">{t("studio.noPreview")}</p>
        )}
      </div>
    </div>
  );
}

/** The number a kill has on the map, in the colour of who died. */
function KillNumber({ nr, side }: { nr: number; side: Side | null }) {
  return (
    <span
      className={cn(
        "grid h-[18px] w-[18px] place-items-center rounded-full font-mono text-xs font-bold leading-none tabular-nums text-[var(--on-accent)]",
        side === "CT" ? "bg-[var(--ct-blue)]" : side === "T" ? "bg-[var(--t-gold)]" : "bg-[var(--text-secondary)]"
      )}
    >
      {nr}
    </span>
  );
}

function EventRow({ event: e, nr, clock, viewerId }: { event: RoundEvent; nr: number | null; clock: string; viewerId: string | null }) {
  const t = useT();
  const time = <span className="whitespace-nowrap font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{clock}</span>;
  if (e.kind !== "kill")
    return (
      <>
        <Bomb className="h-3.5 w-3.5 justify-self-center text-[var(--text-secondary)]" aria-hidden />
        {time}
        <span className="flex min-w-0 items-center gap-1.5 text-[var(--text-secondary)]">
          {e.player && <Name actor={e.player} viewerId={viewerId} />}
          <span className="shrink-0">
            {e.kind === "plant"
              ? e.site
                ? t("raport.mecz.plantSite", { site: e.site })
                : t("raport.mecz.plant")
              : t(e.kind === "defuse" ? "raport.mecz.defused" : "raport.mecz.explosion")}
          </span>
        </span>
      </>
    );
  const tags = [
    e.headshot && "HS",
    e.wallbang && t("raport.mecz.wall"),
    e.throughSmoke && t("raport.mecz.smoke"),
    e.noScope && t("raport.mecz.noScope"),
  ].filter(Boolean);
  const outcome = e.attacker && (e.trade || e.teamKill) && (
    <span className={e.teamKill ? "text-[var(--mistake)]" : "text-[var(--info)]"}>{t(e.teamKill ? "raport.mecz.teamKill" : "raport.mecz.trade")}</span>
  );
  return (
    <>
      {nr == null ? <span /> : <KillNumber nr={nr} side={e.victim.side} />}
      {time}
      {/* Fixed columns, so both nicks line up down the list; on a phone the details go under the weapon. */}
      <span className="grid min-w-0 grid-cols-[minmax(0,1fr)_74px_minmax(0,1fr)] items-center gap-x-1.5 md:max-w-[560px] md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)_34px] md:gap-x-2">
        {e.attacker ? <Name actor={e.attacker} viewerId={viewerId} /> : <span />}
        <span className="min-w-0 text-xs text-[var(--text-secondary)] max-md:py-1 max-md:leading-4 md:truncate">
          <span className="max-md:block max-md:truncate">{!e.attacker && e.weapon === "world" ? t("raport.mecz.noKiller") : weaponDisplayName(e.weapon)}</span>
          <span className="text-[var(--text-tertiary)] max-md:block md:ml-1.5">
            {tags.join(" ")} {outcome && <span className="md:hidden">{outcome}</span>}
          </span>
        </span>
        <Name actor={e.victim} viewerId={viewerId} />
        {outcome && <span className="text-xs max-md:hidden">{outcome}</span>}
      </span>
    </>
  );
}

function Name({ actor, viewerId }: { actor: Actor; viewerId: string | null }) {
  return (
    <span
      title={actor.name}
      className={cn(
        "min-w-0 justify-self-start truncate font-medium max-w-full",
        actor.side === "CT" ? "text-[var(--ct-blue)]" : actor.side === "T" ? "text-[var(--t-gold)]" : "text-[var(--text-primary)]",
        actor.steamId === viewerId && "rounded bg-[var(--accent-muted)] px-1 font-bold"
      )}
    >
      {actor.name}
    </span>
  );
}
