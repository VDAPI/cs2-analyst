import Link from "next/link";
import { ArrowRight, Play, Skull } from "lucide-react";
import { MoreRows } from "@/components/match/more-rows";
import { Panel } from "@/components/studio";
import { InfoPopover } from "@/components/ui";
import { PEEK_TYPES, type PeekTally, type PeekType } from "@/lib/analysis/aim";
import { causeName } from "@/lib/findings/causes";
import { MIN_SHOTS, SMALL_SAMPLE, type MechanicsMoment, type WeaponRow } from "@/lib/findings/mechanics-view";
import type { AimSummary } from "@/lib/findings/report";
import { situationHref } from "@/lib/findings/situations";
import { fmtRoundTime } from "@/lib/findings/view";
import type { Locale } from "@/lib/i18n/config";
import { pluralForm, type TFunction } from "@/lib/i18n/translate";
import { weaponLabel } from "@/lib/utils/weapons";
import { cn } from "@/lib/utils/cn";

/** The one name too long for its column, as players say it. */
export const weaponName = (weapon: string) => (weapon === "deagle" ? "Deagle" : weaponLabel(weapon));

const TOP_MOMENTS = 6;
const QUIET = "text-[var(--text-tertiary)]";
const pct = (part: number, of: number) => `${Math.round((part / of) * 100)}%`;

// ─── Weapons ─────────────────────────────────────────────

const TONE = {
  best: { bar: "bg-[var(--good)]", text: "text-[var(--good)]" },
  worst: { bar: "bg-[var(--warning)]", text: "text-[var(--warning)]" },
  level: { bar: "bg-[var(--accent)]", text: "text-[var(--text-primary)]" },
} as const;

/** The three smaller rates are columns from 640 px and one line of words below it. */
const GRID = "grid grid-cols-[92px_minmax(0,1fr)_44px] items-center gap-x-3 sm:grid-cols-[96px_minmax(0,1fr)_42px_repeat(3,46px)]";

/** Each weapon's accuracy next to everyone else in the match who fired it. */
export function WeaponsPanel({ weapons, t }: { weapons: WeaponRow[]; t: TFunction }) {
  if (weapons.length === 0) return null;
  const sure = weapons.filter((w) => !w.small);
  const small = weapons.filter((w) => w.small);
  const best = weapons.filter((w) => w.out === "best");
  const worst = weapons.filter((w) => w.out === "worst");
  const drawn = sure.filter((w) => !w.unsure);
  const max = Math.max(10, ...drawn.flatMap((w) => [w.accuracy, w.rest?.accuracy ?? 0])) * 1.08;
  const rates = (w: WeaponRow) =>
    [
      { key: "hs", label: t("raport.mechanika.hs"), part: w.headHits, of: w.hits },
      { key: "first", label: t("raport.mechanika.firstBullet"), part: w.firstShotHits, of: w.firstShots },
      { key: "moving", label: t("raport.mechanika.moving"), part: w.firstShotsMoving, of: w.firstShots },
    ].map((r) => ({ ...r, small: r.of < SMALL_SAMPLE, text: r.of === 0 ? "–" : r.of < SMALL_SAMPLE ? `${r.part}/${r.of}` : pct(r.part, r.of) }));
  const row = (w: WeaponRow) => {
    const tone = TONE[w.out ?? "level"];
    return (
      <li key={w.weapon} className="border-t border-[var(--border)] px-3 py-2 first:border-t-0 sm:px-5">
        <div className={cn(GRID, "min-h-7")}>
          <span className={cn("min-w-0 text-sm font-medium", w.small ? QUIET : "text-[var(--text-primary)]")}>
            <span className="block truncate">{weaponName(w.weapon)}</span>
          </span>
          {w.small ? (
            <span className={cn("font-mono text-xs", QUIET)}>
              {w.hits}/{w.shots}
            </span>
          ) : (
            <span className="flex min-w-0 items-center gap-2" title={w.rest ? t("raport.mechanika.restAccuracy", { n: Math.round(w.rest.accuracy) }) : undefined}>
              {/* No bar for a gap nobody can be sure of: beside the certain ones it would look like a verdict. */}
              {w.unsure ? <span className={cn("min-w-0 grow truncate text-xs", QUIET)}>{t("raport.mechanika.fewShotsHere")}</span> : <span className="relative h-2.5 min-w-0 grow rounded-sm bg-[var(--surface-3)]">
                <span className={cn("absolute inset-y-0 left-0 rounded-sm", tone.bar)} style={{ width: `${Math.min(100, (w.accuracy / max) * 100)}%` }} />
                {w.rest && <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-[var(--text-primary)]" style={{ left: `${(w.rest.accuracy / max) * 100}%` }} />}
              </span>}
              <span className={cn("w-[58px] shrink-0 text-right font-mono text-xs tabular-nums", QUIET)}>
                {w.hits}/{w.shots}
              </span>
            </span>
          )}
          <span className={cn("text-right font-mono text-base font-semibold tabular-nums", w.small ? QUIET : tone.text)}>{w.small ? "" : pct(w.hits, w.shots)}</span>
          {rates(w).map((r) => (
            <span key={r.key} title={r.of > 0 ? `${r.part}/${r.of}` : undefined} className={cn("text-right font-mono text-sm tabular-nums max-sm:hidden", r.small || w.small ? QUIET : "text-[var(--text-secondary)]")}>
              {r.text}
            </span>
          ))}
        </div>
        <p className={cn("mt-1 flex gap-x-4 text-xs sm:hidden", QUIET)}>
          {rates(w).map((r) => (
            <span key={r.key}>
              {r.label} <span className={cn("font-mono", !r.small && !w.small && "text-[var(--text-secondary)]")}>{r.text}</span>
            </span>
          ))}
        </p>
      </li>
    );
  };
  return (
    <Panel
      id="mechanika.bronie"
      title={t("raport.mechanika.weapons")}
      summary={worst[0] ? weaponName(worst[0].weapon) : best[0] ? weaponName(best[0].weapon) : `${weaponName(weapons[0].weapon)} ${pct(weapons[0].hits, weapons[0].shots)}`}
      actions={
        <>
          <InfoPopover label={t("raport.mechanika.weapons")}>{t("raport.mechanika.weaponsInfo", { n: SMALL_SAMPLE, shots: MIN_SHOTS })}</InfoPopover>
          <span className="ml-auto truncate text-[13px] text-[var(--text-secondary)]">
            {best.length + worst.length === 0 && t(sure.length === 0 ? "raport.mechanika.weaponsUnsure" : "raport.mechanika.weaponsLevel")}
            {best.length > 0 && (
              <>
                {t("raport.mechanika.weaponBest")} <b className={cn("font-semibold", TONE.best.text)}>{best.map((w) => weaponName(w.weapon)).join(", ")}</b>
              </>
            )}
            {best.length > 0 && worst.length > 0 && " · "}
            {worst.length > 0 && (
              <>
                {t("raport.mechanika.weaponWorst")} <b className={cn("font-semibold", TONE.worst.text)}>{worst.map((w) => weaponName(w.weapon)).join(", ")}</b>
              </>
            )}
          </span>
        </>
      }
    >
      <div aria-hidden className={cn(GRID, "border-b border-[var(--border)] px-3 py-2 text-xs sm:px-5", QUIET)}>
        <span>{t("raport.mechanika.weapon")}</span>
        {/* Under too few shots there are only counts: no bar, no mark, no percentage. */}
        {drawn.length > 0 ? (
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-0.5 bg-[var(--text-primary)]" /> {t("raport.mechanika.restMark")}
          </span>
        ) : (
          <span>{sure.length === 0 && t("raport.mechanika.accuracy")}</span>
        )}
        <span className="justify-self-end">{sure.length > 0 && t("raport.mechanika.accuracy")}</span>
        {(["hs", "firstBullet", "moving"] as const).map((k) => (
          <span key={k} className="text-right max-sm:hidden">
            {t(`raport.mechanika.${k}`)}
          </span>
        ))}
      </div>
      {sure.length > 0 && <ul>{sure.map(row)}</ul>}
      {small.length > 0 &&
        (sure.length === 0 ? (
          <ul>{small.map(row)}</ul>
        ) : (
          <MoreRows label={t("raport.mechanika.fewShots")} preview={small.map((w) => `${weaponName(w.weapon)} ${w.hits}/${w.shots}`).join(" · ")}>
            <ul className="border-t border-[var(--border)]">{small.map(row)}</ul>
          </MoreRows>
        ))}
    </Panel>
  );
}

// ─── Moments ─────────────────────────────────────────────

/** Situations with a mechanical mistake; each opens its clip in the report. */
export function MomentsPanel({
  moments,
  allCostly,
  matchId,
  steamId,
  t,
  locale,
}: {
  moments: MechanicsMoment[];
  /** Costly situations of any kind: the ones without a mechanical mistake are in the report. */
  allCostly: number;
  matchId: string;
  steamId: string;
  t: TFunction;
  locale: Locale;
}) {
  const elsewhere = allCostly - moments.filter((m) => m.situation.costly).length;
  const count = (key: "momentCostly", n: number) => t(`raport.mechanika.${key}.${pluralForm(locale, n)}`, { n });
  const costly = moments.filter((m) => m.situation.costly);
  const sorted = [...costly, ...moments.filter((m) => !m.situation.costly)];
  const top = sorted.length === TOP_MOMENTS + 1 ? sorted.length : TOP_MOMENTS;
  const list = (items: MechanicsMoment[]) => (
    <ul>
      {items.map(({ situation: s, causes }) => {
        const names = causes.map((c) => t(causeName(c)));
        return (
          <li key={s.key} className="border-t border-[var(--border)] first:border-t-0">
            <Link
              href={situationHref(matchId, steamId, s.key)}
              title={names.join(", ")}
              className="group flex min-h-11 items-center gap-3 px-3 py-1.5 text-sm leading-snug hover:bg-[var(--surface-2)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none sm:px-5"
            >
              <span className="flex w-[96px] shrink-0 gap-2 font-mono tabular-nums">
                <span className={cn("font-semibold", s.costly ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>R{s.round}</span>
                <span className={QUIET}>{fmtRoundTime(s.roundTime, s.plantTime)}</span>
              </span>
              <span className={cn("min-w-0 group-hover:text-[var(--text-primary)]", s.costly ? "text-[var(--text-primary)]" : "text-[var(--text-secondary)]")}>
                {names.slice(0, 2).join(", ")}
                {names.length > 2 && <span className={cn("font-mono", QUIET)}> +{names.length - 2}</span>}
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-3">
                {/* A death right after a mistake that cost nothing by itself is no proof against it. */}
                {!s.costly ? (
                  <span className={cn("text-xs", QUIET)}>{t("raport.mechanika.uncostly")}</span>
                ) : (
                  s.death && <Skull className="h-4 w-4 text-[var(--mistake)]" role="img" aria-label={t("raport.mechanika.death")} />
                )}
                <Play className="h-3 w-3 fill-current text-[var(--accent-hover)]" aria-hidden />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
  return (
    <Panel
      id="mechanika.momenty"
      title={t("raport.mechanika.moments")}
      summary={costly.length}
      className="grow-0"
      actions={
        <>
          <InfoPopover label={t("raport.mechanika.moments")}>{t("raport.mechanika.momentsInfo")}</InfoPopover>
          <span className="ml-auto text-[13px] text-[var(--text-secondary)]">
            {costly.length > 0 ? count("momentCostly", costly.length) : t("raport.mechanika.noMoments")}
          </span>
        </>
      }
    >
      {list(sorted.slice(0, top))}
      {sorted.length > top && (
        <MoreRows label={t("raport.mechanika.rest")} count={sorted.length - top}>
          <div className="border-t border-[var(--border)]">{list(sorted.slice(top))}</div>
        </MoreRows>
      )}
      {elsewhere > 0 && <InReport n={elsewhere} matchId={matchId} steamId={steamId} t={t} locale={locale} className="border-t border-[var(--border)] px-3 sm:px-5" />}
    </Panel>
  );
}

/** Costly situations without a mistake of this screen's kind: the way to the rest of them. */
export function InReport({ n, only = false, matchId, steamId, t, locale, className }: { n: number; /** None of them is on this screen. */ only?: boolean; matchId: string; steamId: string; t: TFunction; locale: Locale; className?: string }) {
  return (
    <Link
      href={`/report/${matchId}?player=${steamId}`}
      className={cn("flex min-h-11 items-center gap-2 text-sm text-[var(--accent-hover)] hover:underline focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)] focus-visible:outline-none", className)}
    >
      {t(`raport.mechanika.${only ? "onlyInReport" : "inReport"}.${pluralForm(locale, n)}`, { n })}
      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
    </Link>
  );
}

// ─── Peeks ───────────────────────────────────────────────

export interface PeekData extends AimSummary {
  peekTypes: Record<PeekType, PeekTally>;
  visibility: string;
}

/** Shooting totals nobody is compared on. */
export interface ShotTotals {
  shots: number;
  movingShots: number;
  sprayShots: number;
  sprayShotsMoving: number;
  shotBeforeStop: number;
}

const PEEK_GRID = "grid grid-cols-[112px_minmax(0,1fr)_44px_56px] items-center gap-x-3";
const PEEK_TONES = {
  won: "bg-[var(--good)]",
  lost: "bg-[var(--text-disabled)]",
  undecided: "border border-[var(--text-tertiary)]",
} as const;

/** The peek kinds the player used, as won, lost and undecided bars. */
export function PeeksPanel({ aim, t }: { aim: PeekData; t: TFunction }) {
  const kinds = PEEK_TYPES.map((type) => ({ type, ...(aim.peekTypes[type] ?? { count: 0, won: 0, lost: 0 }) })).filter((k) => k.count > 0);
  if (kinds.length === 0) return null;
  const max = Math.max(...kinds.map((k) => k.count));
  const won = kinds.reduce((s, k) => s + k.won, 0);
  const decided = kinds.reduce((s, k) => s + k.won + k.lost, 0);
  const visibility = (["spotted", "mixed", "fov"] as const).find((v) => v === aim.visibility);
  const summary = decided > 0 ? t("raport.mechanika.peeksWon", { won, n: decided }) : undefined;
  return (
    <Panel
      id="mechanika.peeki"
      title={t("raport.mechanika.peeks")}
      summary={summary}
      actions={
        <>
          {visibility && <InfoPopover label={t("raport.mechanika.peeks")}>{t(`raport.mechanika.visibility.${visibility}`)}</InfoPopover>}
          {summary && <span className="ml-auto text-[13px] text-[var(--text-secondary)]">{summary}</span>}
        </>
      }
    >
      <div className="px-3 pb-3 pt-2 sm:px-5">
        <div className={cn(PEEK_GRID, "min-h-8 text-xs", QUIET)}>
          <span className="col-span-2 flex flex-wrap gap-x-4 text-[var(--text-secondary)]">
            {(["won", "lost", ...(kinds.some((k) => k.count > k.won + k.lost) ? (["undecided"] as const) : [])] as const).map((key) => (
              <span key={key} className="flex items-center gap-1.5">
                <span aria-hidden className={cn("h-2.5 w-2.5 rounded-sm", PEEK_TONES[key])} />
                {t(`raport.mechanika.${key}`)}
              </span>
            ))}
          </span>
          <span className="text-right">{t("raport.mechanika.peekCount")}</span>
          <span className="text-right">{t("raport.mechanika.won")}</span>
        </div>
        <ul>
          {kinds.map((k) => (
            <li key={k.type} className={cn(PEEK_GRID, "min-h-9 text-sm")}>
              <span className="flex items-center gap-1.5 font-medium">
                {t(`raport.mechanika.peekType.${k.type}.name`)}
                <InfoPopover label={t("raport.wspolne.info")}>{t(`raport.mechanika.peekType.${k.type}.info`)}</InfoPopover>
              </span>
              <span role="img" aria-label={t("raport.mechanika.peekResult", { count: k.count, won: k.won, lost: k.lost })} className="flex h-2.5 gap-px">
                {([["won", k.won], ["lost", k.lost], ["undecided", Math.max(0, k.count - k.won - k.lost)]] as const).map(
                  ([key, n]) => n > 0 && <span key={key} className={cn("rounded-sm", PEEK_TONES[key])} style={{ width: `${(n / max) * 100}%` }} />
                )}
              </span>
              <span className="text-right font-mono tabular-nums text-[var(--text-secondary)]">{k.count}</span>
              <span className={cn("text-right font-mono tabular-nums", k.won + k.lost === 0 && QUIET)}>{k.won + k.lost === 0 ? "–" : k.won + k.lost < SMALL_SAMPLE ? `${k.won}/${k.won + k.lost}` : pct(k.won, k.won + k.lost)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

/** Counts nobody is compared on and no other section shows, folded under everything else. */
export function Facts({ aim, mech, t }: { aim: PeekData | null; mech: ShotTotals; t: TFunction }) {
  const fact = (key: "duels" | "unseen" | "firstHits" | "allMoving" | "sprayMoving" | "beforeStop" | "airShots" | "jumps", value: string | number) => ({ label: t(`raport.mechanika.fact.${key}`), value });
  const facts = [
    ...(aim ? [fact("duels", aim.duels), fact("unseen", aim.duelsUnseen), fact("firstHits", `${aim.flicks} / ${aim.trackings}`)] : []),
    fact("allMoving", `${mech.movingShots}/${mech.shots}`),
    fact("sprayMoving", `${mech.sprayShotsMoving}/${mech.sprayShots}`),
    fact("beforeStop", mech.shotBeforeStop),
    ...(aim ? [fact("airShots", aim.airShots), fact("jumps", aim.jumps)] : []),
  ];
  return (
    <MoreRows label={t("raport.mechanika.facts")} preview={facts.slice(0, 3).map((f) => `${f.label} ${f.value}`).join(" · ")} className="border-t-0">
      <dl className="grid grid-cols-1 gap-x-12 border-t border-[var(--border)] px-3 py-1 sm:grid-cols-2 sm:px-5 xl:grid-cols-3">
        {facts.map(({ label, value }) => (
          <div key={label} className="flex min-h-10 items-center justify-between gap-4 text-sm">
            <dt className="text-[var(--text-secondary)]">{label}</dt>
            <dd className="whitespace-nowrap font-mono tabular-nums text-[var(--text-primary)]">{value}</dd>
          </div>
        ))}
      </dl>
    </MoreRows>
  );
}
