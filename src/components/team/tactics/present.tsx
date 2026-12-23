"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import type { RadarConfig } from "@/lib/canvas/radar";
import { clockText, stepName, type BoardSide, type BoardStep } from "@/lib/team/board";
import type { BoardPlace } from "@/lib/team/board-place-name";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { BoardStage, type StageRun } from "./board-stage";

const button =
  "grid h-11 w-11 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-30";

/** "Pokaż": the tactic for the whole room. Only the map; → plays the way to the next step, ← goes back, space plays it all. */
export function Present({
  name,
  start,
  onClose,
  ...stage
}: {
  name: string;
  start: number;
  onClose: (step: number) => void;
  config: RadarConfig | null;
  mapName: string;
  steps: BoardStep[];
  ours: BoardSide | null;
  places: BoardPlace[];
}) {
  const t = useT();
  const { steps } = stage;
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(start);
  const [run, setRun] = useState<StageRun | null>(null);
  const s = steps[step];

  const next = useCallback(() => {
    // Pressed again on the way: skip to where it was going.
    if (run) {
      setRun(null);
      setStep((n) => Math.min(steps.length - 1, n + 1));
    } else if (step < steps.length - 1) setRun({ to: step + 1 });
  }, [run, step, steps.length]);
  const back = useCallback(() => {
    setRun(null);
    setStep((n) => (run ? n : Math.max(0, n - 1)));
  }, [run]);
  const play = useCallback(() => {
    if (run) return setRun(null);
    if (step >= steps.length - 1) setStep(0);
    setRun({ to: steps.length });
  }, [run, step, steps.length]);
  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onClose(step);
  }, [onClose, step]);

  useEffect(() => {
    // Not on iPhones, and only right after a click; the overlay covers the screen either way.
    void root.current?.requestFullscreen?.().catch(() => {});
  }, []);
  useEffect(() => {
    let was = !!document.fullscreenElement;
    // Esc in full screen is taken by the browser: leaving it closes the show.
    const onChange = () => {
      if (was && !document.fullscreenElement) close();
      was = !!document.fullscreenElement;
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [close]);

  function onKeyDown(e: React.KeyboardEvent) {
    // Clickers for slides send PageDown / PageUp.
    if (["ArrowRight", "PageDown"].includes(e.key)) next();
    else if (["ArrowLeft", "PageUp"].includes(e.key)) back();
    else if (e.key === " ") play();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && close()}>
      <Dialog.Portal>
        <Dialog.Content
          ref={root}
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            root.current?.focus();
          }}
          tabIndex={-1}
          className="fixed inset-0 z-[80] flex flex-col bg-[var(--canvas)] text-[var(--text-primary)] outline-none"
        >
          <Dialog.Title className="sr-only">{name}</Dialog.Title>
          <BoardStage {...stage} step={step} label={name} run={run} onStep={setStep} onEnd={() => setRun(null)} big className="flex-1" />
          <footer className="flex min-h-16 min-w-0 items-center gap-1 px-2 pb-[env(safe-area-inset-bottom)] sm:gap-2 sm:px-4">
            <button type="button" onClick={back} disabled={step === 0} aria-label={t("teamTactics.prevStep")} className={button}>
              <ChevronLeft className="h-6 w-6" aria-hidden />
            </button>
            <button type="button" onClick={play} aria-label={t(run ? "teamTactics.pause" : "teamTactics.play")} className={button}>
              {run ? <Pause className="h-5 w-5 fill-current" aria-hidden /> : <Play className="h-5 w-5 fill-current" aria-hidden />}
            </button>
            <button type="button" onClick={next} disabled={step >= steps.length - 1} aria-label={t("teamTactics.nextStep")} className={button}>
              <ChevronRight className="h-6 w-6" aria-hidden />
            </button>
            <p aria-live="polite" className="ml-1 flex min-w-0 flex-1 items-baseline gap-x-4 max-sm:flex-col sm:ml-3">
              <span className="flex max-w-full items-baseline gap-x-3 max-sm:flex-wrap">
                <span className="font-mono text-sm tabular-nums text-[var(--text-tertiary)] sm:hidden">
                  {step + 1}/{steps.length}
                </span>
                {s.clock != null && <span className="font-mono text-lg font-semibold tabular-nums sm:text-2xl">{clockText(s.clock)}</span>}
                <span className="truncate font-display text-base font-semibold leading-tight max-sm:basis-full sm:text-2xl">{stepName(s) || t("teamTactics.stepN", { n: step + 1 })}</span>
              </span>
              {s.note && <span className="line-clamp-2 min-w-0 text-sm text-[var(--text-secondary)] sm:text-lg">{s.note}</span>}
            </p>
            <span className={cn("shrink-0 font-mono text-sm tabular-nums text-[var(--text-tertiary)] max-sm:hidden")}>
              {step + 1}/{steps.length}
            </span>
            <button type="button" onClick={close} aria-label={t("teamTactics.close")} className={button}>
              <X className="h-5 w-5" aria-hidden />
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
