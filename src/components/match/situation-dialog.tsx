"use client";

import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { LazyFindingClip } from "@/components/replay/finding-clip-lazy";
import { ShareButton } from "@/components/share/share-button";
import { CLIP_TICK_RATE } from "@/lib/clips/clip";
import type { Cause } from "@/lib/findings/causes";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { ClipSource } from "./situation-board";
import { SituationNav } from "./situation-nav";
import { DeathMark, Nums } from "./situation-parts";
import type { SituationView } from "./situation-view";

/** A clip started from one mistake begins this long before it. */
const FROM_POINT_S = 1;

const STEP = "flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none disabled:opacity-30";

/**
 * One costly situation: its 2D clip, the mistakes one by one until the death,
 * who killed the player with what, one piece of advice, the list it came from
 * and the way into the full replay. Arrow keys step through that list.
 */
export function SituationDialog({
  situation: s,
  cause,
  list,
  source,
  onPick,
  onClose,
}: {
  situation: SituationView;
  /** The card it was opened from: its advice comes first. */
  cause: Cause | null;
  /** Everything the arrows go through, this one included. */
  list: SituationView[];
  source: ClipSource;
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [picked, setPicked] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => setPicked(null), [s.key]);
  const index = list.indexOf(s);
  const total = list.length;
  const onStep = (by: 1 | -1) => onPick(list[(index + by + total) % total].key);

  const point = s.points.find((p) => p.tick === picked) ?? null;
  const lead = s.rows.find((r) => r.cause === cause) ?? s.rows.at(0);
  const rows = lead ? [lead, ...s.rows.filter((r) => r !== lead)] : [];
  const name = lead?.name ?? s.good?.name ?? t("raport.gora.dead.name");
  const range = point ? { from: point.tick - FROM_POINT_S * CLIP_TICK_RATE, to: s.clip.to } : { from: s.clip.from, to: s.clip.to };
  const where = `R${s.round} ${s.time}`;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-[var(--overlay)] animate-fade-in" />
        <Dialog.Content
          aria-describedby={undefined}
          tabIndex={-1}
          onOpenAutoFocus={(e) => {
            // The window itself, so the arrow keys work at once and no control looks picked.
            e.preventDefault();
            opener.current = document.activeElement as HTMLElement | null;
            (e.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={(e) => {
            // Back to the card, row or button the clip was opened from.
            e.preventDefault();
            opener.current?.focus();
          }}
          onKeyDown={(e) => {
            if (total < 2 || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
            e.preventDefault();
            onStep(e.key === "ArrowLeft" ? -1 : 1);
          }}
          className="fixed inset-0 z-[61] flex flex-col bg-[var(--surface-1)] focus:outline-none lg:inset-auto lg:left-1/2 lg:top-1/2 lg:w-[min(1040px,calc(100vw-48px))] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[var(--border-hover)] lg:shadow-[var(--shadow-xl)]"
        >
          <div className="min-h-0 flex-1 overflow-y-auto lg:grid lg:max-h-[calc(100dvh-120px)] lg:grid-cols-[minmax(0,min(620px,100dvh_-_170px))_minmax(320px,1fr)]">
            <div className="mx-auto w-full max-w-[70dvh] lg:max-w-none">
              <LazyFindingClip
                key={`${s.key}:${point?.tick ?? "all"}`}
                matchId={source.matchId}
                mapName={source.mapName}
                mapConfig={source.mapConfig}
                roundNumber={s.round}
                tick={point?.tick ?? s.clip.tick}
                steamId={source.steamId}
                targetSteamId={point ? point.target : s.clip.target}
                severity={s.clip.severity}
                clip={{ before: 0, after: 0 }}
                range={range}
                follow
                marks={s.points.map((p) => p.tick).filter((x) => x >= range.from)}
                share={source.share}
                autoLoad
                label={`${name}, ${where}`}
                exportInfo={{ title: name, subtitle: `${source.mapName} · ${where}`, map: source.mapName, round: s.round }}
                className="rounded-none border-0 lg:border-r"
              />
            </div>

            <div className="min-w-0 lg:relative">
            <div className="flex min-w-0 flex-col gap-3.5 p-4 lg:absolute lg:inset-0 lg:overflow-y-auto lg:p-5">
              <div className="pr-1 text-sm text-[var(--text-secondary)] lg:pr-9">
              <div className="flex min-h-8 items-center gap-2.5">
                <span className="shrink-0 font-mono text-xl font-bold leading-none text-[var(--text-primary)]">{where}</span>
                {s.death ? (
                  <>
                    <DeathMark label={t("raport.gora.death")} neutral={rows.length === 0} />
                    <span className="min-w-0 truncate">
                      {[s.death.name, s.death.weapon, s.death.headshot && t("raport.gora.headshot")].filter(Boolean).join(" · ")}
                    </span>
                  </>
                ) : (
                  <span className="min-w-0 truncate">{s.good ? s.good.name : t("raport.gora.noDeath")}</span>
                )}
              </div>
              {(s.place || s.facts.length > 0) && (
                <p className="mt-0.5 first-letter:uppercase">
                  <Nums>{[s.place, ...s.facts].filter(Boolean).join(" · ")}</Nums>
                </p>
              )}
              </div>

              <div>
                <Dialog.Title className="font-display text-xl font-semibold leading-snug text-[var(--text-primary)]">{lead?.advice ?? s.good?.text ?? t("raport.gora.dead.noMistake")}</Dialog.Title>
                {lead?.note && <p className="mt-1 text-sm text-[var(--text-secondary)]">{lead.note}</p>}
              </div>

              {/* A lone death needs no timeline: the player bar already marks it. */}
              {s.points.length > 1 && (
                <ol aria-label={t("raport.gora.clip.timeline")} className="relative flex overflow-x-auto [scrollbar-width:none]">
                  {s.points.map((p, i) => (
                    <li
                      key={p.tick}
                      className={cn(
                        "relative min-w-12 flex-1 before:absolute before:left-0 before:right-0 before:top-[21px] before:h-0.5 before:bg-[var(--surface-4)]",
                        i === 0 && "before:left-1/2",
                        i === s.points.length - 1 && "before:right-1/2"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setPicked((x) => (x === p.tick ? null : p.tick))}
                        aria-pressed={picked === p.tick}
                        aria-label={`${p.time} ${p.label}`}
                        title={p.label}
                        className="group relative flex h-14 w-full flex-col items-center justify-end gap-1.5 rounded-lg pb-1 font-mono text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none aria-pressed:font-semibold aria-pressed:text-[var(--text-primary)]"
                      >
                        <span className="flex h-6 items-center">
                          <span
                            className={cn(
                              "flex items-center justify-center rounded-full ring-offset-2 ring-offset-[var(--surface-1)] transition-shadow duration-150 group-hover:ring-2 group-hover:ring-[var(--accent)] group-aria-pressed:ring-2 group-aria-pressed:ring-[var(--text-primary)]",
                              p.death ? "h-5 w-5 bg-[var(--mistake)] text-[var(--on-accent)]" : p.kill ? "h-3.5 w-3.5 bg-[var(--accent-2)]" : "h-3.5 w-3.5 border-[3px] border-[var(--mistake)] bg-[var(--surface-1)]"
                            )}
                          >
                            {p.death && <X className="h-3 w-3" strokeWidth={3} aria-hidden />}
                          </span>
                        </span>
                        {p.time}
                      </button>
                    </li>
                  ))}
                </ol>
              )}

              {rows.length > 0 && <ul className="space-y-0.5 text-sm">
                {rows.map((r) => (
                  <li
                    key={r.cause}
                    className={cn(
                      "-mx-2 flex items-baseline justify-between gap-3 rounded-md px-2 py-1 transition-colors duration-150",
                      point?.causes.includes(r.cause) && "bg-[var(--accent-muted)]"
                    )}
                  >
                    <span className="shrink-0 font-semibold text-[var(--text-primary)]">
                      {r.name}
                      {r.count > 1 && <span className="ml-1.5 font-mono text-xs font-normal text-[var(--text-tertiary)]">×{r.count}</span>}
                    </span>
                    <span className="min-w-0 text-right text-[var(--text-secondary)]">
                      <Nums>{r.fact}</Nums>
                    </span>
                  </li>
                ))}
              </ul>}

              {s.numbers.length > 0 && (
                <dl className="flex shrink-0 flex-wrap gap-x-7 gap-y-2.5 border-t border-[var(--border)] pt-3.5">
                  {s.numbers.map((x) => (
                    <div key={x.label} className="min-w-0">
                      <dt className="text-[13px] text-[var(--text-secondary)]">{x.label}</dt>
                      <dd className="font-mono text-base font-semibold tabular-nums">{x.value}</dd>
                    </div>
                  ))}
                </dl>
              )}

              {total > 1 && <SituationNav list={list} current={s.key} onPick={onPick} />}

              {!source.readOnly && (
                <div className="mt-auto flex shrink-0 flex-wrap gap-2 pt-1 [&>button]:h-11 lg:[&>button]:h-10">
                  <Link href={s.replayHref} className={cn(buttonVariants({ variant: "primary" }), "h-10 max-lg:hidden")}>
                    <Play className="h-4 w-4 fill-current" aria-hidden />
                    {t("raport.gora.clip.inReplay")}
                  </Link>
                  {s.share && (
                    <ShareButton
                      label={t("clips.shareClip")}
                      hint={t("clips.shareHint")}
                      request={{ kind: "clip", matchId: source.matchId, steamId: source.steamId, round: s.round, clip: s.share }}
                    />
                  )}
                </div>
              )}
            </div>
            </div>
          </div>

          <Dialog.Close aria-label={t("raport.gora.clip.close")} className={cn(STEP, "absolute right-1.5 top-1.5 hidden lg:flex")}>
            <X className="h-5 w-5" aria-hidden />
          </Dialog.Close>
          <div className="flex shrink-0 items-center justify-between border-t border-[var(--border)] px-2 py-1 pb-[calc(4px+env(safe-area-inset-bottom))] lg:justify-center">
            {/* On a phone the way into the replay stays in reach, whatever the scroll. */}
            <span className="min-w-[84px] lg:hidden">
              {!source.readOnly && (
                <Link href={s.replayHref} className={cn(buttonVariants({ variant: "primary" }), "h-11 gap-1.5 px-3 text-sm")}>
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
                  {t("raport.gora.clip.inReplay")}
                </Link>
              )}
            </span>
            <span className="flex items-center lg:gap-1">
            <button type="button" className={STEP} disabled={total < 2} onClick={() => onStep(-1)} aria-label={t("raport.gora.clip.prev")}>
              <ChevronLeft className="h-5 w-5" aria-hidden />
            </button>
            <span className="min-w-14 text-center text-sm lg:min-w-20 text-[var(--text-secondary)]" aria-live="polite">
              <b className="font-mono font-semibold text-[var(--text-primary)]">{index + 1}</b>{" "}
              <span className="font-mono">{t("raport.gora.outOf", { n: total })}</span>
            </span>
            <button type="button" className={STEP} disabled={total < 2} onClick={() => onStep(1)} aria-label={t("raport.gora.clip.next")}>
              <ChevronRight className="h-5 w-5" aria-hidden />
            </button>
            </span>
            <Dialog.Close className="h-11 min-w-[84px] rounded-lg px-2 text-right text-sm font-semibold lg:hidden">{t("raport.gora.clip.close")}</Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
