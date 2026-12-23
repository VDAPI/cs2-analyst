import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui";

/** Downloads the day as a console config; next to the lineups, or inside a step's "how". */
export function TodayCfg({ day, steamId, file, children }: { day: number; steamId: string; file: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <a
        href={`/api/training/cfg?kind=routine&day=${day}&player=${encodeURIComponent(steamId)}`}
        download={file}
        className={buttonVariants({ variant: "secondary", size: "sm", className: "pointer-coarse:h-11" })}
      >
        <Download className="h-3.5 w-3.5" aria-hidden />
        .cfg
      </a>
      {children}
    </div>
  );
}
