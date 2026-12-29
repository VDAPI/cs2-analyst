"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, Maximize, X } from "lucide-react";
import type { RadarConfig } from "@/lib/canvas/radar";
import { stepName, type BoardSide, type BoardStep } from "@/lib/team/board";
import type { BoardPlace } from "@/lib/team/board-place-name";
import { useT } from "@/lib/i18n/client";
import { BoardStage, type StageRun } from "./board-stage";
import { StepAxis } from "./step-axis";
import { StepTasks, TaskStrip } from "./step-tasks";
import { numbered, usePlayback, useWide } from "./use-playback";

const button =
  "grid h-11 w-11 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-30";

/** "Pokaż": the tactic for the whole room. → plays the way to the next step, ← goes back, space plays it all, 1–5 shows one player's job. */
export function Present({
  name,
  sub,
  start,
  me,
  onClose,
  ...stage
}: {
  name: string;
  /** Small under the step: the tactic, and whose it is when it is not ours. */
  sub: string;
  start: number;
  /** The viewer's own token, picked from the start. */
  me: string | null;
  onClose: (step: number) => void;
  config: RadarConfig | null;
  mapName: string;
  steps: BoardStep[];
  ours: BoardSide | null;
  places: BoardPlace[];
}) {
  const t = useT();
  const { steps, ours, places } = stage;
  const root = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(Math.min(start, steps.length - 1));
  const [run, setRun] = useState<StageRun | null>(null);
  const [focus, setFocus] = useState(me);
  const [full, setFull] = useState(false);
  const { head, flying, onFrame } = usePlayback(steps.length);
  const wide = useWide();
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
  const close = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    onClose(step);
  };

  const enter = () => void root.current?.requestFullscreen?.().catch(() => {});
  useEffect(() => {
    // Not on iPhones, and only right after a click; the overlay covers the window either way.
    enter();
    // Leaving full screen (Esc, a call, another window) only makes it smaller: the show goes on.
    const onChange = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  function onKeyDown(e: React.KeyboardEvent) {
    // Clickers for slides send PageDown / PageUp.
    if (["ArrowRight", "PageDown"].includes(e.key)) next();
    else if (["ArrowLeft", "PageUp"].includes(e.key)) back();
    else if (e.key === " ") play();
    else if (/^[0-9]$/.test(e.key)) setFocus((had) => numbered(steps, ours, e.key, had));
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  const pick = (id: string) => {
    const nade = s.items.find((i) => i.id === id && i.kind === "util");
    const who = nade?.kind === "util" ? (nade.by ?? null) : id;
    setFocus((had) => (had === who ? null : who));
  };

  const stepButtons = (
    <>
      <button type="button" onClick={back} disabled={step === 0 && !run} aria-label={t("teamTactics.prevStep")} className={button}>
        <ChevronLeft className="h-6 w-6" aria-hidden />
      </button>
      <button type="button" onClick={next} disabled={step >= steps.length - 1} aria-label={t("teamTactics.nextStep")} className={button}>
        <ChevronRight className="h-6 w-6" aria-hidden />
      </button>
    </>
  );
  const closeButton = (
    <button type="button" onClick={close} aria-label={t("teamTactics.close")} className={button}>
      <X className="h-5 w-5" aria-hidden />
    </button>
  );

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
          // Esc may be taking the window out of full screen: that one does not close the show.
          onEscapeKeyDown={(e) => document.fullscreenElement && e.preventDefault()}
          tabIndex={-1}
          className="fixed inset-0 z-[80] flex flex-col bg-[var(--canvas)] text-[var(--text-primary)] outline-none"
        >
          <Dialog.Title className="sr-only">{name}</Dialog.Title>
          <div className="flex min-h-0 flex-1">
            <BoardStage {...stage} step={step} label={name} run={run} focus={focus} onPlayer={setFocus} onStep={setStep} onEnd={() => setRun(null)} onFrame={onFrame} title={stepName(s) || t("teamTactics.stepN", { n: step + 1 })} sub={sub} note={s.note} big bar={!wide && <>{stepButtons}{closeButton}</>} className="flex-1" />
            {wide && (
              <aside className="w-[340px] shrink-0 overflow-y-auto border-l border-[var(--border)] bg-[var(--surface-1)]">
                <StepTasks steps={steps} step={step} ours={ours} places={places} focus={focus} flying={flying} onSelect={pick} big />
              </aside>
            )}
          </div>
          {!wide && <TaskStrip steps={steps} step={step} ours={ours} places={places} focus={focus} onFocus={setFocus} />}
          <footer className="flex min-w-0 items-center border-t border-[var(--border)] bg-[var(--surface-1)] pb-[env(safe-area-inset-bottom)] sm:px-2">
            {wide && stepButtons}
            <StepAxis
              steps={steps}
              step={step}
              playing={!!run}
              head={head}
              onPick={(n) => {
                setRun(null);
                setStep(n);
              }}
              onPlay={play}
              onAdd={null}
              className="h-[72px] flex-1"
            />
            {wide && !full && (
              <button type="button" onClick={enter} aria-label={t("teamTactics.fullScreen")} title={t("teamTactics.fullScreen")} className={button}>
                <Maximize className="h-5 w-5" aria-hidden />
              </button>
            )}
            {wide && closeButton}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
