"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/client";
import { roleKey } from "@/lib/roles/view";
import type { RoleCount, SquadMatch, SquadPlayer } from "@/lib/team/squad";
import { cn } from "@/lib/utils/cn";
import { mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";

const HALF = 40;
/** A rating this far from 1.00 fills the bar. */
const FULL = 0.5;

/** Heading of one part of an open player row. */
export const PartTitle = ({ children }: { children: React.ReactNode }) => <h4 className="label-overline text-[var(--text-secondary)]">{children}</h4>;

/** Rating of every team match, oldest first, as bars from the 1.00 line; a bar opens the match. */
export function RatingBars({ form, matches }: { form: SquadPlayer["form"]; matches: SquadMatch[] }) {
  const t = useT();
  const few = matches.length <= 8;
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <PartTitle>{t("teamSquad.ratingByMatch")}</PartTitle>
        <span className="font-mono text-xs text-[var(--text-tertiary)]">{t("teamSquad.ratingLine")}</span>
      </div>
      <ol className="mt-2 flex">
        {matches.map((m, i) => {
          const rating = form[i];
          const map = mapDisplayName(m.map);
          const h = rating == null ? 0 : Math.max(2, Math.min(1, Math.abs(rating - 1) / FULL) * HALF);
          const label =
            rating == null
              ? t("teamSquad.notPlayed", { map, us: m.us, them: m.them })
              : t("teamSquad.ratingOne", { map, us: m.us, them: m.them, rating: rating.toFixed(2) });
          return (
            <li key={m.id} className="min-w-0 max-w-14 flex-1">
              <Link
                href={`/matches/${m.id}/team`}
                aria-label={label}
                title={label}
                className="group/bar flex flex-col items-center rounded focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
              >
                <span className="relative block w-full" style={{ height: HALF * 2 + 1 }}>
                  <span className="absolute inset-x-0 h-px bg-[var(--border-hover)]" style={{ top: HALF }} />
                  {rating != null && (
                    <span
                      className={cn(
                        "absolute inset-x-[2px] mx-auto max-w-6 group-hover/bar:brightness-125",
                        rating >= 1 ? "rounded-t bg-[var(--good)]" : "rounded-b bg-[var(--text-tertiary)]",
                      )}
                      style={rating >= 1 ? { height: h, bottom: HALF + 1 } : { height: h, top: HALF + 1 }}
                    />
                  )}
                </span>
                {few && <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">{rating == null ? "–" : rating.toFixed(2)}</span>}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mapThumbUrl(m.map)} alt="" className={cn("mt-1 h-5 w-5 max-w-full object-contain brightness-200", rating == null && "opacity-30")} />
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Matches the row's small chart goes back to. */
const FORM_MATCHES = 8;
const FORM_HALF = 12;

/** The last ratings as tiny bars from the 1.00 line; the numbers are in the open row. */
export function FormBars({ form }: { form: SquadPlayer["form"] }) {
  const last = form.slice(-FORM_MATCHES);
  return (
    <span aria-hidden className="relative flex gap-0.5" style={{ height: FORM_HALF * 2 + 1 }}>
      <span className="absolute inset-x-0 h-px bg-[var(--border-hover)]" style={{ top: FORM_HALF }} />
      {last.map((rating, i) => {
        const h = rating == null ? 0 : Math.max(2, Math.min(1, Math.abs(rating - 1) / FULL) * FORM_HALF);
        return (
          <span key={i} className="relative w-1.5">
            {rating != null && (
              <span
                className={cn("absolute inset-x-0", rating >= 1 ? "rounded-t-sm bg-[var(--good)]" : "rounded-b-sm bg-[var(--text-tertiary)]")}
                style={rating >= 1 ? { height: h, bottom: FORM_HALF + 1 } : { height: h, top: FORM_HALF + 1 }}
              />
            )}
          </span>
        );
      })}
    </span>
  );
}

export function useRoleName() {
  const t = useT();
  return (r: RoleCount) => {
    // "Support" is what is left when no job fits: that is what it says.
    if (r.role === "support") return t("teamSquad.noRole");
    const name = t(roleKey(r.role));
    const text = name.charAt(0).toUpperCase() + name.slice(1);
    return r.site ? t("teamSquad.site", { role: text, site: r.site }) : text;
  };
}

/** What the player did on each side, counted over the matches the roles are known for. */
export function RoleBars({ roles }: { roles: SquadPlayer["roles"] }) {
  const t = useT();
  const name = useRoleName();
  return (
    <div className="min-w-0">
      <PartTitle>{t("teamSquad.roles")}</PartTitle>
      <ul className="mt-2 space-y-1.5">
        {(["T", "CT"] as const).flatMap((side) => {
          const of = roles[side].reduce((n, r) => n + r.n, 0);
          return roles[side].slice(0, 3).map((r, i) => (
            <li key={`${side}${r.role}`} className="grid grid-cols-[22px_minmax(0,84px)_minmax(0,1fr)_auto] items-center gap-2 text-[13px]">
              <span className={cn("font-mono font-semibold", side === "T" ? "text-[var(--t-gold)]" : "text-[var(--ct-blue)]")}>{i === 0 ? side : ""}</span>
              <span className="truncate">{name(r)}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-4)]">
                <span
                  className={cn("block h-full rounded-full", side === "T" ? "bg-[var(--t-gold)]" : "bg-[var(--ct-blue)]", i > 0 && "opacity-50")}
                  style={{ width: `${(r.n / of) * 100}%` }}
                />
              </span>
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                {r.n}/{of}
              </span>
            </li>
          ));
        })}
      </ul>
    </div>
  );
}
