import { Play } from "lucide-react";
import { MapThumb } from "@/components/match";
import { RoleTag } from "@/components/profile/role-tag";
import type { PublicProfileShow } from "@/lib/progress/public-profile";

/** What a switch adds to the profile, drawn as it looks there; made-up values, so it says "example". */
export function ShowPreview({ kind, example, roles, won }: { kind: keyof PublicProfileShow; example: string; roles: string[]; won: string }) {
  return (
    <figure className="rounded-md bg-[var(--surface-1)] px-3 pb-2.5 pt-1.5">
      <figcaption className="mb-1.5 text-xs text-[var(--text-tertiary)]">{example}</figcaption>
      {kind === "role" && (
        <div className="flex gap-1.5">
          <RoleTag side="T" role="entry" label={roles[0]} />
          <RoleTag side="CT" role="anchor" label={roles[1]} />
        </div>
      )}
      {kind === "faceit" && (
        <div className="flex items-center gap-4">
          <span className="relative ml-1 mt-1 grid h-12 w-12 place-items-center rounded-full bg-[var(--surface-3)] font-display font-bold text-[var(--accent-hover)] shadow-[0_0_0_2px_var(--accent)]">
            CS
            <span className="absolute -bottom-1 -right-1.5 grid h-6 w-6 place-items-center rounded-full border-2 border-[var(--surface-1)] bg-[var(--faceit)] font-mono text-xs font-bold text-[var(--on-accent)]">
              7
            </span>
          </span>
          <span className="text-[13px] text-[var(--text-secondary)]">
            <span aria-hidden className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-[var(--faceit)]" />
            FACEIT: krzychu
          </span>
        </div>
      )}
      {kind === "maps" && (
        <div className="flex items-center gap-2.5">
          <MapThumb map="de_mirage" size="sm" />
          <span className="font-display font-bold">Mirage</span>
          <span className="ml-auto pl-4 text-xs text-[var(--text-secondary)]">
            <span className="font-mono text-sm font-bold text-[var(--text-primary)]">9/14</span> {won}
          </span>
        </div>
      )}
      {kind === "clips" && (
        <div className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-[var(--on-accent)]">
            <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden />
          </span>
          <span className="font-display font-bold">Clutch 1v3</span>
          <span className="ml-auto pl-4 font-mono text-xs text-[var(--text-secondary)]">0:14</span>
        </div>
      )}
    </figure>
  );
}
