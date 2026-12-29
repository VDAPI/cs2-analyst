"use client";

import { useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleUserRound, Columns3 } from "lucide-react";
import { Panel } from "@/components/studio";
import { Button, InfoPopover } from "@/components/ui";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";

export interface ScoreboardPlayer {
  steamId: string;
  name: string;
  kills: number;
  deaths: number;
  assists: number;
  adr: number;
  rating: number;
  hsPercent: number;
  firstKills: number;
  firstDeaths: number;
  /** Deaths a teammate avenged. */
  tradedDeaths: number;
  wallbangs: number;
  smokeKills: number;
}

export interface ScoreboardTeam {
  name: string;
  score: number;
  /** Best rating first. */
  players: ScoreboardPlayer[];
}

interface Column {
  key: string;
  label: string;
  title: string;
  /** Behind "more columns" (`phone`: only on a phone). */
  more?: boolean | "phone";
  cell: (p: ScoreboardPlayer) => ReactNode;
  /** The number the match-best is picked by; none where more isn't better. */
  best?: (p: ScoreboardPlayer) => number;
}

/** Rating bar: 2.00 is full, the notch is an average match. */
const RATING_FULL = 2;

/** A whole team as one row: sums, and averages for ADR, rating and HS. */
function teamTotal(team: ScoreboardTeam): ScoreboardPlayer {
  const sum = (key: Exclude<keyof ScoreboardPlayer, "steamId" | "name">) => team.players.reduce((s, p) => s + p[key], 0);
  const n = Math.max(1, team.players.length);
  const kills = sum("kills");
  return {
    steamId: "",
    name: team.name,
    kills,
    deaths: sum("deaths"),
    assists: sum("assists"),
    adr: sum("adr") / n,
    rating: sum("rating") / n,
    hsPercent: kills > 0 ? team.players.reduce((s, p) => s + p.hsPercent * p.kills, 0) / kills : 0,
    firstKills: sum("firstKills"),
    firstDeaths: sum("firstDeaths"),
    tradedDeaths: sum("tradedDeaths"),
    wallbangs: sum("wallbangs"),
    smokeKills: sum("smokeKills"),
  };
}

/** Both teams in one table, so columns line up. The match-best of each column is lime; a row opens that player's report. */
export function ScoreboardTable({
  matchId,
  teams,
  viewerId,
  bestRating,
}: {
  matchId: string;
  teams: ScoreboardTeam[];
  viewerId: string | null;
  bestRating: string | null;
}) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [all, setAll] = useState(false);
  const dec = (v: number, digits: number) =>
    v.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const plus = (v: number) => (v > 0 ? `+${v}` : String(v));

  const columns: Column[] = [
    { key: "k", label: t("raport.mecz.col.k"), title: t("raport.mecz.col.kTitle"), cell: (p) => p.kills, best: (p) => p.kills },
    { key: "d", label: t("raport.mecz.col.d"), title: t("raport.mecz.col.dTitle"), cell: (p) => p.deaths, best: (p) => -p.deaths },
    { key: "a", more: "phone", label: t("raport.mecz.col.a"), title: t("raport.mecz.col.aTitle"), cell: (p) => p.assists },
    {
      key: "diff",
      more: "phone",
      label: t("raport.mecz.col.diff"),
      title: t("raport.mecz.col.diffTitle"),
      cell: (p) => plus(p.kills - p.deaths),
      best: (p) => p.kills - p.deaths,
    },
    { key: "adr", label: t("raport.mecz.col.adr"), title: t("raport.mecz.col.adrTitle"), cell: (p) => dec(p.adr, 1), best: (p) => p.adr },
    {
      key: "rating",
      label: t("raport.mecz.col.rating"),
      title: t("raport.mecz.col.ratingTitle"),
      cell: (p) => (
        <span className="inline-flex items-center gap-2.5">
          <span aria-hidden className="relative h-1 w-16 rounded-full bg-[var(--surface-4)] max-lg:hidden">
            <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--text-tertiary)]" style={{ width: `${Math.min(1, p.rating / RATING_FULL) * 100}%` }} />
            <span className="absolute -inset-y-[3px] left-1/2 w-px bg-[var(--text-secondary)]" />
          </span>
          <span className="font-semibold">{dec(p.rating, 2)}</span>
        </span>
      ),
      best: (p) => Number(p.rating.toFixed(2)),
    },
    { key: "first", label: t("raport.mecz.col.first"), title: t("raport.mecz.col.firstTitle"), cell: (p) => `${p.firstKills}:${p.firstDeaths}`, best: (p) => p.firstKills - p.firstDeaths },
    { key: "traded", more: "phone", label: t("raport.mecz.col.traded"), title: t("raport.mecz.col.tradedTitle"), cell: (p) => `${p.tradedDeaths}/${p.deaths}` },
    { key: "hs", more: "phone", label: t("raport.mecz.col.hs"), title: t("raport.mecz.col.hsTitle"), cell: (p) => `${p.hsPercent.toFixed(0)}%` },
    { key: "wall", more: true, label: t("raport.mecz.col.wall"), title: t("raport.mecz.col.wall"), cell: (p) => p.wallbangs },
    { key: "smoke", more: true, label: t("raport.mecz.col.smoke"), title: t("raport.mecz.col.smoke"), cell: (p) => p.smokeKills },
  ];
  const shown = columns.filter((c) => all || c.more !== true);
  const everyone = teams.flatMap((team) => team.players);
  const bestOf = new Map(shown.map((c) => [c.key, c.best && Math.max(...everyone.map(c.best))]));
  /** Lime only for a real lead: nobody's zero, nor a number half the lobby shares. */
  const isBest = (c: Column, p: ScoreboardPlayer) => {
    const top = bestOf.get(c.key);
    return !!c.best && !!top && c.best(p) === top && everyone.filter((x) => c.best?.(x) === top).length <= 2;
  };
  const cell = (c: Column) =>
    cn("h-11 py-0 text-right md:h-8", all ? "px-2.5" : "px-1 md:px-2.5", !all && c.more === "phone" && "max-md:hidden", !all && c.key === "first" && "max-md:pr-3");
  const last = cn("h-11 w-11 py-0 pl-0 pr-2 text-right md:h-8 md:pr-4", !all && "max-md:hidden");

  /** The whole row is a target for the mouse; the keyboard has the link on the name. */
  const openRow = (e: MouseEvent, href: string) => {
    if ((e.target as HTMLElement).closest("a")) return;
    if (e.metaKey || e.ctrlKey) window.open(href, "_blank", "noopener");
    else router.push(href);
  };

  return (
    <Panel
      id="mecz.gracze"
      title={t("raport.mecz.players")}
      summary={bestRating && `${t("raport.mecz.col.rating")} ${bestRating}`}
      actions={
        <>
          <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mecz.tableInfo")}</InfoPopover>
          <Button variant="ghost" size="sm" className="ml-auto max-md:-mr-3" aria-expanded={all} onClick={() => setAll((x) => !x)}>
            <Columns3 className="h-4 w-4" aria-hidden />
            {t(all ? "raport.mecz.fewerColumns" : "raport.mecz.moreColumns")}
          </Button>
        </>
      }
    >
      <div className="table-scroll">
        <table className={cn("data-table", !all && "max-md:text-[13px]")}>
          <thead>
            <tr>
              <th scope="col" className="py-1 pl-4 text-xs font-medium normal-case tracking-normal md:pl-5">
                {t("raport.mecz.player")}
              </th>
              {shown.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn(cell(c), "h-auto py-1.5 align-bottom font-sans text-xs font-medium normal-case leading-4 tracking-normal md:h-auto", !all && "max-md:whitespace-normal")}
                >
                  <abbr title={c.title} className="no-underline">
                    {c.label}
                  </abbr>
                </th>
              ))}
              <th className={cn(last, "h-auto md:h-auto")}>
                <span className="sr-only">{t("raport.mecz.profile")}</span>
              </th>
            </tr>
          </thead>
          {teams.map((team) => (
            <tbody key={team.name}>
              <tr className="[&>td]:bg-[var(--surface-2)] [&>td]:font-semibold [&>td]:text-[var(--text-primary)]">
                <td className="h-11 py-0 pl-4 pr-2.5 font-display max-md:text-xs md:h-8 md:pl-5">
                  {team.name}
                  {/* A frame, so "bobr +4" and its score don't read as one number. */}
                  <span className="ml-1.5 rounded bg-[var(--surface-4)] px-1 py-0.5 font-mono tabular-nums md:ml-2 md:px-1.5">{team.score}</span>
                </td>
                {shown.map((c) => (
                  <td key={c.key} className={cell(c)}>
                    {c.cell(teamTotal(team))}
                  </td>
                ))}
                <td className={last} />
              </tr>
              {team.players.map((p) => {
                const me = p.steamId === viewerId;
                const href = `/report/${matchId}?player=${p.steamId}`;
                return (
                  <tr
                    key={p.steamId}
                    onClick={(e) => openRow(e, href)}
                    className={cn("group cursor-pointer", me && "[&>td]:bg-[color-mix(in_srgb,var(--accent)_16%,var(--surface-1))]")}
                  >
                    <td className="h-11 max-w-[104px] py-0 pl-4 pr-1 md:h-8 md:max-w-[220px] md:pl-5">
                      <Link
                        href={href}
                        title={t("raport.mecz.openReport", { name: p.name })}
                        className={cn(
                          "block truncate leading-[44px] text-[var(--text-primary)] group-hover:text-[var(--accent-hover)] focus-visible:text-[var(--accent-hover)] md:leading-8",
                          me ? "font-bold" : "font-medium"
                        )}
                      >
                        {p.name}
                      </Link>
                    </td>
                    {shown.map((c) => (
                      <td key={c.key} className={cn(cell(c), isBest(c, p) ? "font-semibold text-[var(--accent-2)]" : (me || c.key === "rating") && "text-[var(--text-primary)]")}>
                        {c.cell(p)}
                      </td>
                    ))}
                    <td className={last}>
                      <Link
                        href={`/players/${p.steamId}`}
                        aria-label={t("raport.mecz.openProfile", { name: p.name })}
                        title={t("raport.mecz.openProfile", { name: p.name })}
                        className="inline-grid h-8 w-8 place-items-center rounded-md text-[var(--text-tertiary)] hover:bg-[var(--surface-4)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11"
                      >
                        <CircleUserRound className="h-4 w-4" aria-hidden />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </Panel>
  );
}
