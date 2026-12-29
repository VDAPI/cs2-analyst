import Link from "next/link";
import { ArrowLeft, ChevronDown, Play, UserRound } from "lucide-react";
import { MapThumb, ResultBadge, resultFor } from "@/components/match";
import { RoundLineLegend } from "@/components/match/round-line";
import { ReportTour } from "@/components/onboarding/report-tour";
import { ShareButton } from "@/components/share/share-button";
import { buttonVariants } from "@/components/ui";
import type { TourContext } from "@/lib/onboarding/tour";
import type { TFunction } from "@/lib/i18n/format";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";
import type { ReportMatch, ReportPlayer } from "./report-data";
import { ReportMenu } from "./report-menu";

const ICON = "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none sm:h-10 sm:w-10";

export interface ReportHeaderProps {
  match: ReportMatch;
  player: ReportPlayer;
  counts: Map<string, number>;
  /** The signed-in player's SteamID: shown as "Ty". */
  account: string | null;
  /** Link of another player's report; null on a public link, which is about one player. */
  hrefOf: ((steamId: string) => string) | null;
  /** Back link, replay and sharing: the uploader's own report only. */
  own: boolean;
  tour: { context: TourContext; autoStart: boolean; persist: boolean } | null;
  /** h2 where the page already has its own title. */
  as?: "h1" | "h2";
  t: TFunction;
  decimals: (n: number, digits: number) => string;
}

/** Costly situations of a player; red only when there are any. */
const Count = ({ n }: { n: number }) => <b className={cn("font-mono font-bold", n > 0 ? "text-[var(--mistake)]" : "text-[var(--text-tertiary)]")}>{n}</b>;

/** Everything about the match in one line: map, own score, player, numbers, replay, share and the guide. */
export function ReportHeader({ match, player, counts, account, hrefOf, own, tour, as: Title = "h1", t, decimals }: ReportHeaderProps) {
  const [mine, enemy] = player.team === "CT" ? [match.scoreCT, match.scoreT] : [match.scoreT, match.scoreCT];
  const result = resultFor(player.team, match.scoreCT, match.scoreT);
  const nameOf = (p: ReportPlayer) => (p.steamId === account ? t("raport.gora.you") : p.name);
  // The player's own team first, the most to fix first.
  const players = [...match.players].sort(
    (a, b) => Number(b.team === player.team) - Number(a.team === player.team) || (counts.get(b.steamId) ?? 0) - (counts.get(a.steamId) ?? 0)
  );
  const pick = (
    <>
      <UserRound className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden />
      <span className="min-w-0 max-w-24 truncate xl:max-w-32">{nameOf(player)}</span>
      <Count n={counts.get(player.steamId) ?? 0} />
    </>
  );
  const pickClass = "flex h-11 min-w-0 max-w-full items-center gap-2 xl:max-w-52 rounded-lg border border-[var(--border-hover)] bg-[var(--surface-2)] px-3 text-sm font-semibold sm:h-10";

  return (
    <header className="flex flex-wrap items-center xl:flex-nowrap gap-x-3 gap-y-2">
      {own && (
        <Link href={`/matches/${match.id}`} aria-label={t("raport.gora.back")} title={t("raport.gora.back")} className={cn(ICON, "-ml-3 -mr-2 sm:-ml-2")}>
          <ArrowLeft className="h-[18px] w-[18px]" aria-hidden />
        </Link>
      )}
      <MapThumb map={match.map} className="hidden sm:block" />
      <Title className="font-display text-[22px] font-bold leading-none sm:text-2xl">{mapDisplayName(match.map)}</Title>
      <span className="font-mono text-[22px] font-bold leading-none text-[var(--text-secondary)]" aria-label={t("raport.gora.scoreAria", { result: "", own: mine, enemy }).trim()}>
        <b className={result === "W" ? "text-[var(--accent-2)]" : result === "L" ? "text-[var(--text-primary)]" : undefined}>{mine}</b>:{enemy}
      </span>
      {/* The whole word where the line has room for it, so a long nickname never breaks it. */}
      <ResultBadge result={result} full className="hidden py-1 sm:inline-flex xl:hidden min-[90rem]:inline-flex" />
      <ResultBadge result={result} className="hidden py-1 xl:inline-flex min-[90rem]:hidden" />

      <div data-tour="player" className="order-2 flex min-w-0 basis-full items-center gap-3 xl:order-none xl:ml-2 xl:basis-auto xl:gap-4">
        {hrefOf ? (
          <ReportMenu
            label={t("raport.gora.pickAria", { name: nameOf(player), n: counts.get(player.steamId) ?? 0 })}
            className={cn(pickClass, "hover:border-[var(--accent)]")}
            panelClassName="w-60"
            trigger={
              <>
                {pick}
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
              </>
            }
          >
            <p className="label-overline px-2.5 pb-1 pt-1.5 text-[var(--text-tertiary)]">{t("raport.gora.pickTitle")}</p>
            <nav aria-label={t("onboarding.demo.pick")} className="max-h-[60dvh] overflow-y-auto">
              {players.map((p, i) => (
                <Link
                  key={p.steamId}
                  href={hrefOf(p.steamId)}
                  scroll={false}
                  aria-current={p === player ? "true" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors duration-150 hover:bg-[var(--surface-4)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none aria-[current=true]:bg-[var(--accent-muted)] aria-[current=true]:font-semibold lg:h-9",
                    i > 0 && players[i - 1].team !== p.team && "mt-1.5"
                  )}
                >
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", p.team === "CT" ? "bg-[var(--ct-blue)]" : "bg-[var(--t-gold)]")} aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{nameOf(p)}</span>
                  <Count n={counts.get(p.steamId) ?? 0} />
                </Link>
              ))}
            </nav>
          </ReportMenu>
        ) : (
          <span className={pickClass}>{pick}</span>
        )}
        <dl className="flex shrink-0 grow justify-between gap-2 sm:grow-0 sm:justify-start sm:gap-4">
          {[
            ["K/D", `${player.kills}/${player.deaths}`],
            ["ADR", decimals(player.adr, 1)],
            ["Rating", decimals(player.hltvRating, 2)],
          ].map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1 leading-none sm:flex-row sm:items-baseline sm:gap-1.5">
              <dt className="text-xs text-[var(--text-tertiary)]">{label}</dt>
              <dd className="font-mono text-sm font-semibold sm:text-base">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div data-tour="actions" className="-mr-2 ml-auto flex items-center sm:gap-1">
        {own && (
          <>
            <Link
              href={`/replay/${match.id}?player=${player.steamId}`}
              aria-label={t("raport.gora.replay")}
              className={cn(buttonVariants({ variant: "primary" }), "mr-1 h-11 w-11 p-0 sm:h-10 sm:w-auto sm:px-3.5")}
            >
              <Play className="h-4 w-4 fill-current" aria-hidden />
              <span className="hidden sm:inline">{t("raport.gora.replay")}</span>
            </Link>
            {/* The shared button, as an icon: its name stays for screen readers. */}
            <span
              title={t("share.button")}
              className="flex [&>button]:h-11 [&>button]:w-11 [&>button]:gap-0 [&>button]:p-0 [&>button]:text-[0px] [&>button]:text-[var(--text-secondary)] sm:[&>button]:h-10 sm:[&>button]:w-10 [&_svg]:h-[18px] [&_svg]:w-[18px]"
            >
              <ShareButton variant="ghost" request={{ kind: "report", matchId: match.id, steamId: player.steamId }} />
            </span>
          </>
        )}
        <ReportMenu
          label={t("raport.gora.help.title")}
          align="right"
          className={ICON}
          panelClassName="w-72 p-3"
          trigger={
            <span className="flex h-5 w-5 items-center justify-center rounded-full border border-current font-mono text-xs font-semibold leading-none" aria-hidden>
              i
            </span>
          }
        >
          <dl className="space-y-2 text-[13px] leading-snug">
            {(["costly", "share", "judged"] as const).map((k) => (
              <div key={k}>
                <dt className="font-semibold text-[var(--text-primary)]">{t(`raport.gora.help.${k}`)}</dt>
                <dd className="text-[var(--text-secondary)]">{t(`raport.gora.help.${k}Body`)}</dd>
              </div>
            ))}
            {/* Wide screens have it beside the line itself. */}
            <div className="lg:hidden">
              <dt className="font-semibold text-[var(--text-primary)]">{t("raport.gora.help.line")}</dt>
              <dd className="mt-1.5"><RoundLineLegend costly replay={own} className="flex-wrap" /></dd>
            </div>
          </dl>
          {tour && (
            <ReportTour {...tour} className="mt-3 h-10 w-full border border-[var(--border-hover)] text-[var(--text-primary)]" />
          )}
        </ReportMenu>
      </div>
    </header>
  );
}
