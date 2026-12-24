"use client";

import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import { useRadarImage } from "@/components/maps/use-canvas";
import type { RadarConfig } from "@/lib/canvas/radar";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { StageContext } from "./stage-context";
import { StageController } from "./stage-controller";

const ControllerContext = createContext<StageController | null>(null);

/** Holds the camera and the tools' layers. Wraps the live and notes providers and the whole screen. */
export function StageProvider({ children }: { children: ReactNode }) {
  const [controller] = useState(() => new StageController());
  return (
    <ControllerContext.Provider value={controller}>
      <StageContext.Provider value={controller}>{children}</StageContext.Provider>
    </ControllerContext.Provider>
  );
}

function useController(): StageController {
  const c = useContext(ControllerContext);
  if (!c) throw new Error("<ReplayStage> outside <StageProvider>");
  return c;
}

export interface ReplayStageProps {
  mapName: string;
  mapConfig: RadarConfig | null;
  /** What the map shows, for screen readers. */
  label: string;
  className?: string;
  /** Floats over the map; the children take their own clicks. */
  children?: ReactNode;
}

/** The map: fills its parent and plays the replay-player store's round. One per page. */
export function ReplayStage({ mapName, mapConfig, label, className, children }: ReplayStageProps) {
  const controller = useController();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const radar = useRadarImage(mapConfig?.radarImage);

  useEffect(() => controller.setMap(mapConfig, radar, mapName), [controller, mapConfig, radar, mapName]);
  useEffect(() => (canvasRef.current ? controller.attach(canvasRef.current) : undefined), [controller]);

  return (
    <div className={cn("relative h-full w-full overflow-hidden bg-[var(--canvas)]", className)}>
      <canvas ref={canvasRef} role="img" aria-label={label} className="absolute inset-0 h-full w-full touch-none select-none" />
      {children}
      <ZoomButtons controller={controller} />
    </div>
  );
}

function ZoomButtons({ controller }: { controller: StageController }) {
  const t = useT();
  const zoomed = useSyncExternalStore(controller.onZoom, controller.isZoomed, () => false);
  const btn =
    "flex h-10 w-10 items-center justify-center max-lg:h-11 max-lg:w-11 rounded-lg border border-[var(--border)] bg-[var(--glass-bg)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none";
  // Fingers pinch: on touch only the way back to the whole map, and only once it's needed.
  const mouseOnly = cn(btn, "pointer-coarse:hidden");
  return (
    <div className="absolute right-2 top-2 flex flex-col gap-1">
      <button type="button" className={mouseOnly} aria-label={t("replay2d.player.zoomIn")} title={t("replay2d.player.zoomIn")} onClick={() => controller.zoomBy(1.6)}>
        <Plus className="h-4 w-4" aria-hidden />
      </button>
      {zoomed && (
        <>
          <button type="button" className={mouseOnly} aria-label={t("replay2d.player.zoomOut")} title={t("replay2d.player.zoomOut")} onClick={() => controller.zoomBy(1 / 1.6)}>
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <button type="button" className={btn} aria-label={t("replay2d.player.wholeMap")} title={t("replay2d.player.wholeMap")} onClick={controller.showWholeMap}>
            <Maximize2 className="h-4 w-4" aria-hidden />
          </button>
        </>
      )}
    </div>
  );
}
