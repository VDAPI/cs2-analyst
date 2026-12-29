"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, Play, Users } from "lucide-react";
import { Badge, UserAvatar, type BadgeProps } from "@/components/ui";
import { replayHref } from "@/components/studio/replay-link";
import { pluralForm } from "@/lib/i18n/format";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { NEW_TO_MAP, type Party, type PlayerOnMap, type PlayerTag } from "@/lib/scouting/insights";

const fixed = (x: number | null) => (x === null ? "–" : x.toFixed(2));

const TAG_VARIANT: Record<PlayerTag, BadgeProps["variant"]> = {
  danger: "warning",
  weak: "success",
  awp: "default",
  hot: "neutral",
  cold: "neutral",
  newToMap: "neutral",
};

/** A team's players on the map, most dangerous first, and who of them queues together. */
export function Roster({ players, parties, own, kdShown }: { players: PlayerOnMap[]; parties: Party[]; own?: boolean; /** The K/D on this map stands in the panel next to this one. */ kdShown: boolean }) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      {parties.map((p) => (
        <p key={p.players.join()} className="flex items-start gap-2 border-b border-[var(--divider)] px-3 py-2 text-[13px] text-[var(--text-secondary)] sm:px-5">
          <Users className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden />
          <span className="min-w-0 break-words">
            {t("scouting.party", { names: p.players.join(", ") })} · {t("scouting.fact.party", { n: p.matches, of: p.of })}
          </span>
        </p>
      ))}
      <table className="w-full table-fixed text-sm [&_td:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:first-child]:pl-3 [&_th:last-child]:pr-3 sm:[&_td:first-child]:pl-5 sm:[&_td:last-child]:pr-5 sm:[&_th:first-child]:pl-5 sm:[&_th:last-child]:pr-5">
        <thead>
          <tr className="text-xs text-[var(--text-tertiary)]">
            <th className="py-2 text-left font-medium">{t("scouting.colPlayer")}</th>
            <th className="w-[5.25rem] py-2 text-right font-medium sm:w-28">{t(kdShown ? "scouting.colHere" : "scouting.colMap")}</th>
            <th className="w-24 py-2 text-right font-medium sm:w-32">{t("scouting.colRecent")}</th>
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
                <td className="py-2.5 pr-2">
                  <div className="flex items-start gap-3">
                    <UserAvatar name={p.nickname} image={p.avatar} size="md" />
                    <div className="min-w-0">
                      <a
                        href={`https://www.faceit.com/${locale}/players/${encodeURIComponent(p.nickname)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate font-semibold pointer-coarse:-my-3 pointer-coarse:py-3 text-[var(--text-primary)] hover:text-[var(--accent-hover)]"
                      >
                        {p.nickname}
                      </a>
                      <p className="truncate font-mono text-xs text-[var(--text-tertiary)]">{p.elo !== null ? `${p.elo} ELO` : p.level !== null && `LVL ${p.level}`}</p>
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
                        <Link href={replayHref({ matchId: demo.matchId, round: demo.round, player: demo.steamId })} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-hover)] hover:underline pointer-coarse:min-h-11">
                          <Play className="h-3 w-3 fill-current" aria-hidden />
                          {t("scouting.demoReplay")}
                        </Link>
                      )}
                    </div>
                  </div>
                </td>
                <td className="py-2.5 text-right font-mono text-[var(--text-primary)]">
                  {kdShown ? (
                    (matches ?? "–")
                  ) : (
                    <>
                      {/* From a few matches it would contradict the plan, which then goes by all maps. */}
                      {matches && matches >= NEW_TO_MAP ? fixed(kd) : "–"}
                      <span className="block font-sans text-xs tabular-nums text-[var(--text-tertiary)]">
                        {matches ? t(`scouting.matchesShort.${pluralForm(locale, matches)}`, { n: matches }) : matches === 0 && t("scouting.never")}
                      </span>
                    </>
                  )}
                </td>
                <td className="py-2.5 text-right font-mono text-[var(--text-primary)]">
                  <span className="inline-flex items-center gap-0.5">
                    {Trend && <Trend className={cn("h-3.5 w-3.5", hot ? "text-[var(--good)]" : "text-[var(--mistake)]")} role="img" aria-label={t(hot ? "scouting.tag.hot" : "scouting.tag.cold")} />}
                    {fixed(p.recent.kd)}
                  </span>
                  {/* The arrow compares with the player's usual K/D, so that is the number under it. */}
                  <span className="block font-sans text-xs tabular-nums text-[var(--text-tertiary)]">
                    {Trend ? t("scouting.usually", { kd: fixed(p.lifetime.kd) }) : p.recent.matches > 0 && t("scouting.wins", { won: p.recent.wins, n: p.recent.matches })}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
