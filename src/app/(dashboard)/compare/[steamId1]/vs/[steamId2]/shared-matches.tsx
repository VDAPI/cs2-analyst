import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Play } from "lucide-react";
import { MapThumb } from "@/components/match";
import { Panel } from "@/components/studio";
import { cn } from "@/lib/utils/cn";
import { formatShortDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { weaponLabel } from "@/lib/utils/weapons";
import type { Locale } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { fmtNumber } from "../../../compare-ui";
import type { Duel, SharedMatchView, SharedRound } from "../../../load";
import { PLAYER_COLORS } from "../../../player-colors";

/** The one name too long for its half of a row, as players say it. */
const weaponShort = (weapon: string) => (weapon === "deagle" ? "Deagle" : weaponLabel(weapon));

interface Props {
  /** Panel id. */
  id: string;
  shared: SharedMatchView[];
  /** Whose view the replay opens on. */
  steamId: string;
  t: TFunction;
  locale: Locale;
}

const SUMMARY =
  "flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2 transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] [&::-webkit-details-marker]:hidden";

/** Matches they both played: opponents open to their duels, teammates to their rounds. */
export function SharedMatches({ id, shared, steamId, t, locale }: Props) {
  const recent = shared.filter((m) => m.detail);
  const older = shared.filter((m) => !m.detail);
  return (
    <Panel
      id={id}
      title={t("raport.porownanie.sharedTitle")}
      summary={shared.length}
      actions={<span className="ml-auto font-mono text-sm font-semibold">{shared.length}</span>}
    >
      {recent.map((m, i) => (
        <details key={m.id} open={i === 0} className="group border-t border-[var(--border)] first:border-t-0">
          <summary className={SUMMARY}>
            <MatchLine match={m} t={t} locale={locale} />
            <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-tertiary)] transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          {m.opponents ? (
            <Duels duels={m.detail!.duels} matchId={m.id} steamId={steamId} t={t} />
          ) : (
            <Rounds rounds={m.detail!.rounds} matchId={m.id} steamId={steamId} t={t} />
          )}
          <Link
            href={`/report/${m.id}?player=${steamId}`}
            className="flex min-h-11 items-center justify-center border-t border-[var(--divider)] text-[13px] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]"
          >
            {t("raport.porownanie.openReport")}
          </Link>
        </details>
      ))}
      {older.length > 0 && (
        <details className="group border-t border-[var(--border)]">
          <summary className={cn(SUMMARY, "min-h-11 text-sm text-[var(--text-secondary)]")}>
            {t("raport.porownanie.older")} <span className="font-mono text-[13px]">{older.length}</span>
            <ChevronDown className="ml-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          {older.map((m) => (
            <Link key={m.id} href={`/report/${m.id}?player=${steamId}`} className={cn(SUMMARY, "border-t border-[var(--divider)]")}>
              <MatchLine match={m} t={t} locale={locale} />
            </Link>
          ))}
        </details>
      )}
    </Panel>
  );
}

function MatchLine({ match: m, t, locale }: { match: SharedMatchView; t: TFunction; locale: Locale }) {
  const pair = m.opponents ? [m.duels.a, m.duels.b] : [fmtNumber(locale, m.a.rating, 2), fmtNumber(locale, m.b.rating, 2)];
  return (
    <>
      <MapThumb map={m.map} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-[var(--text-primary)]">
          {mapDisplayName(m.map)} <span className="font-mono text-[var(--text-secondary)]">{m.score.own}:{m.score.opp}</span>
        </span>
        <span className="block truncate text-xs text-[var(--text-tertiary)]">
          {formatShortDate(m.date)}, {t(m.opponents ? "raport.porownanie.opponents" : "raport.porownanie.teammates")}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block whitespace-nowrap font-mono text-[15px] font-semibold tabular-nums">
          <span style={{ color: PLAYER_COLORS.p1 }}>{pair[0]}</span>
          <span className="text-[var(--text-tertiary)]"> : </span>
          <span style={{ color: PLAYER_COLORS.p2 }}>{pair[1]}</span>
        </span>
        <span className="block text-xs text-[var(--text-tertiary)]">
          {t(m.opponents ? "raport.porownanie.duelsShort" : "raport.porownanie.rating")}
        </span>
      </span>
    </>
  );
}

function Duels({ duels, matchId, steamId, t }: { duels: Duel[]; matchId: string; steamId: string; t: TFunction }) {
  if (duels.length === 0) {
    return <p className="px-4 py-5 text-center text-sm text-[var(--text-tertiary)]">{t("raport.porownanie.noDuels")}</p>;
  }
  const kill = (d: Duel, side: "a" | "b"): ReactNode =>
    d.winner === side && (
      <span className={cn("flex min-w-0 items-center gap-1.5", side === "a" && "flex-row-reverse")}>
        <span className="truncate font-semibold" style={{ color: PLAYER_COLORS[side === "a" ? "p1" : "p2"] }}>{weaponShort(d.weapon)}</span>
        {d.headshot && (
          <span className="rounded-[3px] border border-[var(--border-hover)] px-1 font-mono text-xs font-semibold leading-4 text-[var(--text-secondary)]">
            {t("raport.porownanie.hs")}
          </span>
        )}
      </span>
    );
  return (
    <ol>
      {duels.map((d) => (
        <li key={d.tick}>
          <Link
            href={`/replay/${matchId}?round=${d.round}&tick=${d.tick}&player=${steamId}`}
            title={t("raport.porownanie.openReplay")}
            className="group/duel grid min-h-11 grid-cols-[minmax(0,1fr)_128px_minmax(0,1fr)] items-center gap-1.5 border-t border-[var(--divider)] px-4 text-[13px] transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]"
          >
            <span className="min-w-0">{kill(d, "a")}</span>
            <span className="grid h-8 grid-cols-[12px_26px_minmax(0,1fr)] items-center gap-1.5 whitespace-nowrap rounded-md bg-[var(--accent-muted)] px-2 font-mono text-xs text-[var(--text-secondary)] group-hover/duel:bg-[var(--accent)] group-hover/duel:text-[var(--on-accent)]">
              <Play className="h-3 w-3 fill-current text-[var(--accent)] group-hover/duel:text-[var(--on-accent)]" aria-hidden />
              <b className="font-semibold text-[var(--text-primary)] group-hover/duel:text-[var(--on-accent)]">R{d.round}</b>
              <span className="text-right">{d.clock}</span>
            </span>
            <span className="min-w-0">{kill(d, "b")}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function Rounds({ rounds, matchId, steamId, t }: { rounds: SharedRound[]; matchId: string; steamId: string; t: TFunction }) {
  const cell = (line: SharedRound["a"], color: string) => (
    <span className="flex h-6 items-center justify-center gap-0.5 font-mono text-[13px] font-semibold" style={{ color }}>
      {line.kills > 0 && line.kills}
      {line.died && <span className="text-[var(--mistake)]">×</span>}
      {line.kills === 0 && !line.died && <span className="text-[var(--text-disabled)]">·</span>}
    </span>
  );
  return (
    <div className="px-4 pb-3">
      <ol className="grid grid-cols-6 gap-1">
        {rounds.map((r) => (
          <li key={r.round}>
            <Link
              href={`/replay/${matchId}?round=${r.round}&player=${steamId}`}
              title={t("raport.porownanie.openReplay")}
              aria-label={t("raport.porownanie.roundLabel", { n: r.round })}
              className="block overflow-hidden rounded bg-[var(--surface-2)] transition-colors hover:bg-[var(--surface-3)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]"
            >
              {cell(r.a, PLAYER_COLORS.p1)}
              <span className="block bg-[var(--surface-3)] text-center font-mono text-xs leading-5 text-[var(--text-tertiary)]">{r.round}</span>
              {cell(r.b, PLAYER_COLORS.p2)}
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-2 flex gap-4 text-xs text-[var(--text-tertiary)]">
        <span><b className="font-mono text-[var(--text-secondary)]">2</b> {t("raport.porownanie.legendKills")}</span>
        <span><b className="font-mono text-[var(--mistake)]">×</b> {t("raport.porownanie.legendDeath")}</span>
      </p>
    </div>
  );
}
