"use client";

import { useState } from "react";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, Link2, Maximize, Minimize } from "lucide-react";
import { LiveControl } from "@/components/replay/live/live";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { useReplayPlayer } from "@/stores/replay-player";
import { LayerItems } from "./layer-items";
import { LiveStartItem } from "./live-start";
import { Menu, MenuItem } from "./menu";
import { LinkItems } from "./on-demand";
import { useReplayScreen } from "./replay-context";
import { BuyLabel } from "./roster";
import { RoundGrid, RoundStrip } from "./round-strip";
import { focusRing, iconButton, sideText } from "./styles";
import { toggleFullscreen, useFullscreen } from "./use-fullscreen";

const BACK = "/replay";

export function TopBar({ wide }: { wide: boolean }) {
  return wide ? <WideBar /> : <PhoneBar />;
}

function WideBar() {
  const t = useT();
  const { mapName, score } = useReplayScreen();
  const fullscreen = useFullscreen();
  const fullLabel = t(fullscreen ? "replay2d.player.exitFullscreen" : "replay2d.player.fullscreen");
  return (
    <header className="grid h-14 grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-3 px-2">
      <Link href={BACK} title={t("replay2d.player.back")} className={cn("flex h-10 shrink-0 items-center gap-2 justify-self-start rounded-lg px-2 hover:bg-[var(--surface-2)]", focusRing)}>
        <ArrowLeft className="h-[18px] w-[18px]" aria-hidden />
        <span className="sr-only">{t("replay2d.player.back")}: </span>
        <h1 className="font-display text-[17px] font-semibold">{mapName}</h1>
        <span className="font-mono text-[15px] text-[var(--text-secondary)]" title={t("replay2d.player.score")}>
          {score}
        </span>
      </Link>
      <RoundStrip />
      <div className="flex shrink-0 items-center gap-1 justify-self-end">
        <LiveControl />
        <Menu icon={<Link2 className="h-[18px] w-[18px]" aria-hidden />} label={t("replay2d.player.link")}>
          {(close) => <LinkItems onDone={close} />}
        </Menu>
        {fullscreen !== null && (
          <button type="button" className={iconButton} aria-label={fullLabel} title={`${fullLabel} (F)`} onClick={toggleFullscreen}>
            {fullscreen ? <Minimize className="h-[18px] w-[18px]" aria-hidden /> : <Maximize className="h-[18px] w-[18px]" aria-hidden />}
          </button>
        )}
      </div>
    </header>
  );
}

/** On its side the phone has the room for whole 44 px. */
const phoneButton = cn(iconButton, "[@media(min-width:560px)_and_(max-height:520px)]:w-11");

const ours = "underline decoration-2 underline-offset-4";

function PhoneBar() {
  const t = useT();
  const { mapName, score, roundScore, ownSide, rounds, stepRound, buys } = useReplayScreen();
  const round = useReplayPlayer((s) => s.roundNumber);
  const bought = buys[round];
  const fullscreen = useFullscreen();
  const [picking, setPicking] = useState(false);
  return (
    <header className="flex h-12 items-center justify-between px-1">
      <h1 className="sr-only">{mapName}</h1>
      <Link href={BACK} aria-label={t("replay2d.player.back")} className={phoneButton}>
        <ArrowLeft className="h-[18px] w-[18px]" aria-hidden />
      </Link>
      <div className="flex items-center gap-0.5">
        <button type="button" className={phoneButton} aria-label={t("replay2d.player.prevRound")} disabled={round <= (rounds[0]?.number ?? 1)} onClick={() => stepRound(-1)}>
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <Dialog.Root open={picking} onOpenChange={setPicking}>
          <Dialog.Trigger className={cn("flex h-11 items-center gap-2 rounded-lg bg-[var(--surface-2)] pl-3 pr-2.5 text-left", focusRing)}>
            <span className="leading-[17px]">
              <span className="block text-[15px]">
                {t("replay2d.player.round")} <span className="font-mono">{round}</span>
              </span>
              <span className="block text-xs leading-[15px] text-[var(--text-secondary)]">
                {mapName} <span className="font-mono">{score}</span>
              </span>
            </span>
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden />
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-[60] bg-[var(--overlay)] animate-fade-in" />
            <Dialog.Content
              aria-describedby={undefined}
              onOpenAutoFocus={(e) => {
                // On the round being watched, not on the first one.
                const on = (e.currentTarget as HTMLElement).querySelector<HTMLElement>("[aria-current]");
                if (!on) return;
                e.preventDefault();
                on.focus();
              }}
              className="fixed inset-x-0 bottom-0 z-[61] rounded-t-2xl border-t border-[var(--border-hover)] bg-[var(--surface-2)] px-3 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-3.5 focus:outline-none"
            >
              <Dialog.Title className="sr-only">{t("replay2d.player.rounds")}</Dialog.Title>
              <RoundGrid onPick={() => setPicking(false)} />
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
        <button type="button" className={phoneButton} aria-label={t("replay2d.player.nextRound")} disabled={round >= (rounds.at(-1)?.number ?? 1)} onClick={() => stepRound(1)}>
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="flex items-center">
        {/* One width whatever they bought: the arrows stay put from round to round. */}
        <div className={cn("flex flex-col items-center", Object.keys(buys).length > 0 && "w-[68px]")}>
          <span className="font-mono text-lg font-bold leading-5" title={t("replay2d.player.scoreBefore")}>
            {/* Ours is underlined: the sides swap, the colours alone don't tell. */}
            <span className={cn(sideText.CT, ownSide === "CT" && ours)}>{roundScore.CT}</span>
            <span className="font-normal text-[var(--text-tertiary)]">:</span>
            <span className={cn(sideText.T, ownSide === "T" && ours)}>{roundScore.T}</span>
          </span>
          {bought && (
            <span className="flex gap-1.5 leading-4">
              {/* A pistol round is one for both: in nobody's colour. */}
              <BuyLabel side="CT" className={bought.CT.buy === "PISTOL" ? undefined : sideText.CT} />
              {bought.CT.buy !== "PISTOL" && <BuyLabel side="T" className={sideText.T} />}
            </span>
          )}
        </div>
        <Menu icon={<Ellipsis className="h-5 w-5" aria-hidden />} label={t("replay2d.player.more")}>
          {(close) => (
            <>
              <LiveStartItem onDone={close} />
              <LinkItems onDone={close} />
              {fullscreen !== null && (
                <MenuItem
                  icon={fullscreen ? <Minimize className="h-[18px] w-[18px]" aria-hidden /> : <Maximize className="h-[18px] w-[18px]" aria-hidden />}
                  onClick={() => {
                    toggleFullscreen();
                    close();
                  }}
                >
                  {t(fullscreen ? "replay2d.player.exitFullscreen" : "replay2d.player.fullscreen")}
                </MenuItem>
              )}
              <div className="my-1 h-px bg-[var(--border)]" />
              <LayerItems />
            </>
          )}
        </Menu>
      </div>
    </header>
  );
}
