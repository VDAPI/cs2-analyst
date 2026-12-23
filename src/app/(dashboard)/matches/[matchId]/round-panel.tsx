"use client";

import { Suspense, use } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ChevronUp, Play } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui";
import { fmtRoundTime } from "@/lib/findings/clock";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Actor, RoundEvent, RoundView } from "@/lib/match/overview";
import { momentReplayPath } from "@/lib/sharing/share";
import { BUY_TYPE_LABELS, type BuyTypeKey } from "@/lib/utils/buyType";
import { cn } from "@/lib/utils/cn";
import { weaponDisplayName } from "@/lib/utils/formatters";
import { otherSide } from "@/lib/utils/sideSplit";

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
  names: [string, string];
  viewerId: string | null;
  tickRate: number;
  replayRounds: number[];
  extras: Promise<RoundExtras>;
  prev: number | null;
  next: number | null;
  onOpen: (round: number | null) => void;
}

/** One round: result, what both teams bought, every kill and bomb event (each opens the replay), my costly situations. */
export function RoundPanel({ extras, ...props }: Props) {
  const { round: r, matchId, names, viewerId, replayRounds, prev, next, onOpen } = props;
  const t = useT();
  const locale = useLocale();
  const maxEquip = Math.max(1, r.own.equip, r.opp.equip);
  const money = (n: number) => t("raport.mecz.money", { n: n.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { useGrouping: "always" }) });

  return (
    <section aria-label={t("raport.mecz.round", { n: r.number })} className="mt-3 border-t border-[var(--border)] pt-2">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="flex items-center max-md:w-full">
          <Button variant="ghost" size="icon" className="-ml-2 px-0" disabled={prev == null} aria-label={t("raport.mecz.prev")} onClick={() => onOpen(prev)}>
            <ChevronLeft className="h-5 w-5" aria-hidden />
          </Button>
          <h3 className="min-w-20 text-center font-display text-base font-semibold" aria-live="polite">
            {t("raport.mecz.round", { n: r.number })}
          </h3>
          <Button variant="ghost" size="icon" className="px-0" disabled={next == null} aria-label={t("raport.mecz.next")} onClick={() => onOpen(next)}>
            <ChevronRight className="h-5 w-5" aria-hidden />
          </Button>
          <p className="ml-3 text-[13px] text-[var(--text-secondary)] max-md:ml-auto max-md:text-right">
            <b className={cn("font-semibold", viewerId ? (r.won ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]") : "text-[var(--text-primary)]")}>
              {viewerId ? t(`raport.mecz.result.${r.won ? "W" : "L"}`) : names[r.won ? 0 : 1]}
            </b>{" "}
            {t(`raport.mecz.end.${r.end ?? "none"}`)}
          </p>
        </div>

        {r.own.equip + r.opp.equip > 0 && (
          <dl className="grid grid-cols-[auto_minmax(64px,1fr)_auto_auto] items-center gap-x-2.5 text-[13px] leading-5 max-md:w-full">
            {([r.own, r.opp] as const).map((x, i) => (
              <div key={i} className="contents">
                <dt className="text-[var(--text-secondary)]">{i === 0 && viewerId ? t("raport.mecz.usShort") : names[i]}</dt>
                <dd aria-hidden className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-3)] md:w-16">
                  <span
                    className={cn("block h-full rounded-full", (i === 0 ? r.side : otherSide(r.side)) === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]")}
                    style={{ width: `${(x.equip / maxEquip) * 100}%` }}
                  />
                </dd>
                <dd className="text-right font-mono tabular-nums">{money(x.equip)}</dd>
                <dd className="text-[var(--text-secondary)]">{buyLabel(x.buy)}</dd>
              </div>
            ))}
          </dl>
        )}

        {r.marks.length > 0 && (
          <ul className="flex min-w-0 flex-1 flex-wrap gap-x-4 gap-y-1 text-[13px]">
            {[...new Set(r.marks.map((m) => m.steamId))].map((id) => {
              const own = r.marks.filter((m) => m.steamId === id).sort((a, b) => Number(a.won != null) - Number(b.won != null));
              const clutch = own.find((m) => m.won != null);
              return (
                <li key={id} className="flex min-w-0 items-center gap-1.5">
                  {own.map((m) => (
                    <b key={m.label} className="rounded bg-[var(--surface-3)] px-1.5 font-mono font-semibold leading-5">
                      {m.label}
                    </b>
                  ))}
                  <span className={cn("truncate", own[0].me ? "font-semibold" : "text-[var(--text-secondary)]")}>{own[0].name}</span>
                  {clutch && (
                    <span className={clutch.won ? "text-[var(--good)]" : "text-[var(--text-tertiary)]"}>
                      {t(clutch.won ? "raport.mecz.clutchWon" : "raport.mecz.clutchLost")}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex gap-2 max-md:w-full md:ml-auto">
          {replayRounds.includes(r.number) && (
            <Link
              href={`/replay/${matchId}?round=${r.number}${viewerId ? `&player=${viewerId}` : ""}`}
              className={buttonVariants({ variant: "primary", size: "sm", className: "max-md:flex-1" })}
            >
              <Play className="h-3.5 w-3.5" aria-hidden />
              {t("raport.mecz.replayRound", { n: r.number })}
            </Link>
          )}
          <Button variant="ghost" size="sm" className="px-2 max-md:min-w-11" aria-label={t("raport.mecz.collapse")} onClick={() => onOpen(null)}>
            <ChevronUp className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>

      {r.events.length === 0 ? (
        <p className="py-3 text-[13px] text-[var(--text-tertiary)]">{t(r.end ? "raport.mecz.quiet" : "raport.mecz.empty")}</p>
      ) : (
        <Suspense fallback={<RoundBody {...props} extras={NO_EXTRAS} loading />}>
          <LoadedBody {...props} extras={extras} />
        </Suspense>
      )}
    </section>
  );
}

type BodyProps = Omit<Props, "extras" | "prev" | "next" | "onOpen" | "names"> & { extras: RoundExtras; loading?: boolean };

function LoadedBody({ extras, ...props }: Omit<BodyProps, "extras"> & { extras: Promise<RoundExtras> }) {
  return <RoundBody {...props} extras={use(extras)} />;
}

function RoundBody({ matchId, round: r, viewerId, tickRate, replayRounds, extras, loading }: BodyProps) {
  const t = useT();
  const start = extras.liveStarts[r.number];
  const seconds = (tick: number) => (tick - start) / tickRate;
  const clock = (tick: number) =>
    start == null ? "" : fmtRoundTime(seconds(tick), r.plantTick == null ? null : seconds(r.plantTick));
  const situations = extras.situations[r.number] ?? [];
  const hasReplay = replayRounds.includes(r.number);

  return (
    <div className={cn("mt-2 grid gap-x-6 gap-y-3", viewerId && "lg:grid-cols-[minmax(0,1fr)_212px]")}>
      <ol aria-label={t("raport.mecz.events")} className="gap-4 md:columns-2">
        {r.events.map((e, i) => {
          const row = <EventRow event={e} clock={e.late ? t("raport.mecz.late") : clock(e.tick)} viewerId={viewerId} />;
          const cls = "grid min-h-11 relative grid-cols-[52px_minmax(0,1fr)_14px] items-center gap-2 rounded-md px-1.5 text-[13px] md:min-h-7 md:grid-cols-[52px_minmax(0,1fr)]";
          const watched = e.kind === "kill" ? (e.victim.steamId === viewerId ? viewerId : e.attacker?.steamId ?? e.victim.steamId) : e.player?.steamId;
          return (
            <li key={i} className="break-inside-avoid">
              {hasReplay ? (
                <Link
                  prefetch={false}
                  href={momentReplayPath(matchId, { round: r.number, tick: Math.max(0, e.tick - LEAD_S * tickRate), player: watched })}
                  title={t("raport.mecz.fromHere")}
                  className={cn(
                    cls,
                    "group hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
                  )}
                >
                  {row}
                  <Play
                    className="h-3 w-3 text-[var(--text-tertiary)] md:absolute md:right-1.5 md:group-hover:text-[var(--accent)] md:group-focus-visible:text-[var(--accent)]"
                    aria-hidden
                  />
                </Link>
              ) : (
                <div className={cls}>{row}</div>
              )}
            </li>
          );
        })}
      </ol>

      {viewerId && (
        <div className="border-[var(--border)] max-lg:border-t max-lg:pt-3 lg:border-l lg:pl-4">
          <h4 className="px-1.5 text-xs leading-7 text-[var(--text-tertiary)]">{t("raport.mecz.mySituations")}</h4>
          {situations.length === 0 ? (
            <p className="px-1.5 text-[13px] leading-7 text-[var(--text-secondary)]">{loading ? "…" : t("raport.mecz.noSituations")}</p>
          ) : (
            <ul>
              {situations.map((s) => (
                <li key={s.key}>
                  <Link
                    prefetch={false}
                    href={s.href}
                    className="group flex min-h-11 items-center gap-2 rounded-md px-1.5 text-[13px] hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none md:min-h-7"
                  >
                    <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{clock(s.tick)}</span>
                    <span className="min-w-0 py-1 font-medium leading-tight">{s.name}</span>
                    <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--text-disabled)] group-hover:text-[var(--accent)]" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function EventRow({ event: e, clock, viewerId }: { event: RoundEvent; clock: string; viewerId: string | null }) {
  const t = useT();
  const time = <span className="font-mono text-xs tabular-nums text-[var(--text-tertiary)]">{clock}</span>;
  if (e.kind !== "kill")
    return (
      <>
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
  return (
    <>
      {time}
      <span className="flex min-w-0 items-center gap-x-1.5 max-md:flex-wrap max-md:py-1">
        {e.attacker && <Name actor={e.attacker} viewerId={viewerId} />}
        <span className="shrink-0 whitespace-nowrap text-xs text-[var(--text-secondary)]">
          {weaponDisplayName(e.weapon)}
          {tags.length > 0 && <span className="ml-1 text-[var(--text-tertiary)]">{tags.join(" ")}</span>}
        </span>
        <Name actor={e.victim} viewerId={viewerId} />
        {(e.trade || e.teamKill) && (
          <span className={cn("shrink-0 text-xs", e.teamKill ? "text-[var(--mistake)]" : "text-[var(--info)]")}>
            {t(e.teamKill ? "raport.mecz.teamKill" : "raport.mecz.trade")}
          </span>
        )}
      </span>
    </>
  );
}

function Name({ actor, viewerId }: { actor: Actor; viewerId: string | null }) {
  return (
    <span
      title={actor.name}
      className={cn(
        "min-w-0 truncate font-medium",
        actor.side === "CT" ? "text-[var(--ct-blue)]" : actor.side === "T" ? "text-[var(--t-gold)]" : "text-[var(--text-primary)]",
        actor.steamId === viewerId && "rounded bg-[var(--accent-muted)] px-1 font-bold"
      )}
    >
      {actor.name}
    </span>
  );
}
