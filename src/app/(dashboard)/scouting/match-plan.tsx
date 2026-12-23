"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, Crosshair, MapPin, Skull, Star, Target, Users, Swords, type LucideIcon } from "lucide-react";
import { Badge, UserAvatar, type BadgeProps } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import type { PlanItem, PlayerOnMap, PlayerTag } from "@/lib/scouting/insights";

const fixed = (x: number | null) => (x === null ? "–" : x.toFixed(2));

const PLAN_ICON: Record<PlanItem["kind"], { icon: LucideIcon; color: string }> = {
  danger: { icon: Skull, color: "text-[var(--mistake)]" },
  spot: { icon: MapPin, color: "text-[var(--ct-blue)]" },
  awp: { icon: Crosshair, color: "text-[var(--warning)]" },
  weak: { icon: Target, color: "text-[var(--good)]" },
  party: { icon: Users, color: "text-[var(--accent)]" },
  carry: { icon: Star, color: "text-[var(--accent-2)]" },
  experience: { icon: Swords, color: "text-[var(--good)]" },
  inexperience: { icon: Swords, color: "text-[var(--warning)]" },
};

/** The few facts about this lobby that change how to play it, each with what to do. */
export function MatchPlan({ plan }: { plan: PlanItem[] }) {
  const t = useT();
  const who = (item: PlanItem) => ("name" in item ? item.name : "names" in item ? item.names.join(", ") : null);
  const fact = (item: PlanItem): string => {
    switch (item.kind) {
      case "danger":
      case "weak":
      case "carry":
        return t(item.overall ? "scouting.fact.overall" : "scouting.fact.onMap", { kd: fixed(item.kd), matches: item.matches });
      case "party":
        return t("scouting.fact.party", { matches: item.matches, of: item.of });
      case "spot":
        return t("scouting.fact.spot", { place: item.place, rounds: item.rounds, of: item.of });
      case "awp":
        return t("scouting.fact.awp", { pct: item.pct });
      default:
        return t(`scouting.fact.${item.kind}`, { ours: item.ours, theirs: item.theirs });
    }
  };
  return (
    <>
      {plan.length === 0 && <p className="px-3 py-4 text-sm text-[var(--text-tertiary)] sm:px-5">{t("scouting.planNone")}</p>}
      <ul className="divide-y divide-[var(--divider)]">
        {plan.map((item) => {
          const { icon: Icon, color } = PLAN_ICON[item.kind];
          return (
            <li key={item.kind} className="flex items-start gap-3 px-3 py-3 sm:px-5">
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", color)} aria-hidden />
              <div className="min-w-0">
                <p className="break-words text-sm text-[var(--text-secondary)]">
                  {who(item) && <b className="font-semibold text-[var(--text-primary)]">{who(item)}: </b>}
                  {t(`scouting.do.${item.kind}`)}
                </p>
                <p className="break-words text-[13px] text-[var(--text-tertiary)]">{fact(item)}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

const TAG_VARIANT: Record<PlayerTag, BadgeProps["variant"]> = {
  danger: "error",
  weak: "success",
  awp: "warning",
  hot: "neutral",
  cold: "neutral",
  newToMap: "neutral",
};

/** A team's players on the map, most dangerous first. */
export function PlayersOnMap({ players, own }: { players: PlayerOnMap[]; own?: boolean }) {
  const t = useT();
  return (
    <table className="w-full table-fixed text-sm [&_td:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:first-child]:pl-3 [&_th:last-child]:pr-3 sm:[&_td:first-child]:pl-5 sm:[&_td:last-child]:pr-5 sm:[&_th:first-child]:pl-5 sm:[&_th:last-child]:pr-5">
      <thead>
        <tr className="text-xs text-[var(--text-tertiary)]">
          <th className="py-2 text-left font-medium">{t("scouting.colPlayer")}</th>
          <th className="w-[4.5rem] py-2 text-right font-medium sm:w-24">{t("scouting.colMap")}</th>
          <th className="w-[4.5rem] py-2 text-right font-medium sm:w-24">{t("scouting.colRecent")}</th>
        </tr>
      </thead>
      <tbody>
        {players.map(({ player: p, matches, kd, tags, demo }) => {
          // Form is the arrow next to the K/D.
          const shown = tags.filter((tag) => tag !== "hot" && tag !== "cold" && !(own && tag === "weak"));
          const hot = tags.includes("hot");
          const Trend = hot ? ArrowUp : tags.includes("cold") ? ArrowDown : null;
          return (
            <tr key={p.playerId} className="border-t border-[var(--divider)] align-top">
              <td className="py-3 pr-2">
                <div className="flex items-start gap-3">
                  <UserAvatar name={p.nickname} image={p.avatar} size="md" />
                  <div className="min-w-0">
                    <a
                      href={`https://www.faceit.com/pl/players/${encodeURIComponent(p.nickname)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block truncate font-semibold text-[var(--text-primary)] hover:text-[var(--accent-hover)]"
                    >
                      {p.nickname}
                    </a>
                    <p className="truncate font-mono text-xs text-[var(--text-tertiary)]">
                      {p.level !== null && `LVL ${p.level}`}
                      {p.elo !== null && ` · ${p.elo}`}
                    </p>
                    {shown.length > 0 && (
                      <p className="mt-1 flex flex-wrap gap-1">
                        {shown.map((tag) => (
                          <Badge key={tag} variant={own ? (tag === "danger" ? "lime" : "neutral") : TAG_VARIANT[tag]}>
                            {t(own && tag === "danger" ? "scouting.tag.best" : `scouting.tag.${tag}`)}
                          </Badge>
                        ))}
                      </p>
                    )}
                    {demo && (
                      <Link
                        href={`/matches/${demo.matchId}`}
                        className="mt-1 block text-xs text-[var(--accent-hover)] hover:underline"
                      >
                        {demo.ctSpot
                          ? t("scouting.demoSpot", { place: demo.ctSpot.place, rounds: demo.ctSpot.rounds, of: demo.ctSpot.of })
                          : t("scouting.demoMatches", { n: demo.matches })}
                      </Link>
                    )}
                  </div>
                </div>
              </td>
              <td className="py-3 text-right font-mono text-[var(--text-primary)]">
                {matches ? fixed(kd) : "–"}
                <span className="block text-xs text-[var(--text-tertiary)]">
                  {matches ? t("scouting.matchesShort", { n: matches }) : matches === 0 && t("scouting.never")}
                </span>
              </td>
              <td className="py-3 text-right font-mono text-[var(--text-primary)]">
                <span className="inline-flex items-center gap-0.5">
                  {Trend && <Trend className={cn("h-3.5 w-3.5", hot ? "text-[var(--good)]" : "text-[var(--mistake)]")} role="img" aria-label={t(hot ? "scouting.tag.hot" : "scouting.tag.cold")} />}
                  {fixed(p.recent.kd)}
                </span>
                <span className="block text-xs text-[var(--text-tertiary)]">
                  {p.recent.matches > 0 && `${p.recent.wins}/${p.recent.matches} W`}
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
