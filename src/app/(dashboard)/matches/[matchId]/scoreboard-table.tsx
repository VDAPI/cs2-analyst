"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Columns3 } from "lucide-react";
import { Button, Card, InfoPopover } from "@/components/ui";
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
  cell: (p: ScoreboardPlayer, team?: boolean) => ReactNode;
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

/** Both teams in one table, so columns line up. The match-best rating is lime. */
export function ScoreboardTable({
  teams,
  viewerId,
  bestRating,
}: {
  teams: ScoreboardTeam[];
  viewerId: string | null;
  /** Shared when it is a tie. */
  bestRating: string | null;
}) {
  const t = useT();
  const locale = useLocale();
  const [all, setAll] = useState(false);
  const dec = (v: number, digits: number) =>
    v.toLocaleString(locale === "en" ? "en-US" : "pl-PL", { minimumFractionDigits: digits, maximumFractionDigits: digits });

  const columns: Column[] = [
    { key: "k", label: t("raport.mecz.col.k"), title: t("raport.mecz.col.kTitle"), cell: (p) => p.kills },
    { key: "d", label: t("raport.mecz.col.d"), title: t("raport.mecz.col.dTitle"), cell: (p) => p.deaths },
    { key: "a", more: true, label: t("raport.mecz.col.a"), title: t("raport.mecz.col.aTitle"), cell: (p) => p.assists },
    {
      key: "diff",
      more: true,
      label: t("raport.mecz.col.diff"),
      title: t("raport.mecz.col.diffTitle"),
      cell: (p) => {
        const diff = p.kills - p.deaths;
        return <span className={cn(diff > 0 && "text-[var(--good)]", diff < 0 && "text-[var(--mistake)]")}>{diff > 0 ? `+${diff}` : diff}</span>;
      },
    },
    { key: "adr", label: t("raport.mecz.col.adr"), title: t("raport.mecz.col.adrTitle"), cell: (p) => dec(p.adr, 1) },
    {
      key: "rating",
      label: t("raport.mecz.col.rating"),
      title: t("raport.mecz.col.ratingTitle"),
      cell: (p, team) => (
        <span className="inline-flex items-center gap-3">
          {!all && (
            <span aria-hidden className="relative h-1 w-24 rounded-full bg-[var(--surface-4)] max-lg:hidden">
              <span className="absolute inset-y-0 left-0 rounded-full bg-[var(--text-tertiary)]" style={{ width: `${Math.min(1, p.rating / RATING_FULL) * 100}%` }} />
              <span className="absolute -inset-y-[3px] left-1/2 w-px bg-[var(--text-secondary)]" />
            </span>
          )}
          <span
            className={cn(
              "font-semibold",
              !team && dec(p.rating, 2) === bestRating
                ? "text-[var(--accent-2)]"
                : p.rating >= 1.2
                  ? "text-[var(--good)]"
                  : p.rating >= 0.8
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--mistake)]"
            )}
          >
            {dec(p.rating, 2)}
          </span>
        </span>
      ),
    },
    { key: "first", label: t("raport.mecz.col.first"), title: t("raport.mecz.col.firstTitle"), cell: (p) => `${p.firstKills}:${p.firstDeaths}` },
    { key: "traded", more: "phone", label: t("raport.mecz.col.traded"), title: t("raport.mecz.col.tradedTitle"), cell: (p) => `${p.tradedDeaths}/${p.deaths}` },
    { key: "hs", more: true, label: t("raport.mecz.col.hs"), title: t("raport.mecz.col.hsTitle"), cell: (p) => `${p.hsPercent.toFixed(0)}%` },
    { key: "wall", more: true, label: t("raport.mecz.col.wall"), title: t("raport.mecz.col.wall"), cell: (p) => p.wallbangs },
    { key: "smoke", more: true, label: t("raport.mecz.col.smoke"), title: t("raport.mecz.col.smoke"), cell: (p) => p.smokeKills },
  ];
  const shown = columns.filter((c) => all || c.more !== true);
  const pad = all ? "px-2.5" : "px-1 md:px-3";
  const cell = (c: Column) => cn("h-11 py-0 text-right md:h-8", pad, !all && c.more === "phone" && "max-md:hidden", !all && c.key === "first" && "max-md:pr-3");

  const row = (p: ScoreboardPlayer, team?: boolean) => shown.map((c) => <td key={c.key} className={cell(c)}>{c.cell(p, team)}</td>);

  return (
    <Card className="p-0 md:p-0">
      <div className="flex items-center gap-2 px-4 py-1.5 md:px-5">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold">
          {t("raport.mecz.players")}
          <InfoPopover label={t("raport.wspolne.info")}>{t("raport.mecz.tableInfo")}</InfoPopover>
        </h2>
        <Button variant="ghost" size="sm" className="ml-auto max-md:-mr-3" aria-expanded={all} onClick={() => setAll((x) => !x)}>
          <Columns3 className="h-4 w-4" aria-hidden />
          {t(all ? "raport.mecz.fewerColumns" : "raport.mecz.moreColumns")}
        </Button>
      </div>
      <div className="table-scroll rounded-b-xl">
        <table className={cn("data-table", !all && "max-md:text-[13px]")}>
          <thead>
            <tr>
              <th scope="col" className="py-1 pl-4 text-xs font-medium normal-case tracking-normal md:pl-5">
                {t("raport.mecz.player")}
              </th>
              {shown.map((c) => (
                <th key={c.key} scope="col" className={cn(cell(c), "h-auto py-1 font-sans text-xs font-medium normal-case leading-4 tracking-normal align-bottom md:h-auto", !all && "max-md:whitespace-normal")}>
                  <abbr title={c.title} className="no-underline">
                    {c.label}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          {teams.map((team) => (
            <tbody key={team.name}>
              <tr className="[&>td]:bg-[var(--surface-2)] [&>td]:font-semibold [&>td]:text-[var(--text-primary)]">
                <td className="h-11 py-0 pl-4 pr-2.5 font-display max-md:text-xs md:h-8 md:pl-5">
                  {team.name} <span className="ml-0.5 font-mono md:ml-1 tabular-nums">{team.score}</span>
                </td>
                {row(teamTotal(team), true)}
              </tr>
              {team.players.map((p) => {
                const me = p.steamId === viewerId;
                return (
                  <tr
                    key={p.steamId}
                    className={cn(me && "[&>td]:bg-[color-mix(in_srgb,var(--accent)_16%,var(--surface-1))] [&>td]:text-[var(--text-primary)]")}
                  >
                    <td className="h-11 max-w-[104px] py-0 pl-4 pr-1 md:h-8 md:max-w-[220px] md:pl-5">
                      <Link
                        href={`/players/${p.steamId}`}
                        title={p.name}
                        className={cn(
                          "block truncate leading-[44px] text-[var(--text-primary)] hover:text-[var(--accent-hover)] focus-visible:text-[var(--accent-hover)] md:leading-8",
                          me ? "font-bold" : "font-medium"
                        )}
                      >
                        {p.name}
                      </Link>
                    </td>
                    {row(p)}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </Card>
  );
}
