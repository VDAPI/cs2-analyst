import { Fragment, type ReactNode } from "react";
import type { TFunction } from "@/lib/i18n/translate";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { formatProgressValue } from "@/lib/progress/format";
import { capitalize, initials, profileRoleList, type PublicFormMetric, type PublicProfile } from "@/lib/progress/public-profile";
import { roleKey } from "@/lib/roles/view";
import { getMapConfig, mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";
import { ProfileLine } from "./profile-line";
import { strongRating } from "./result-tone";
import { RoleTag } from "./role-tag";

/** The head of a public profile, the part a player shows off: who, how they play, the last matches and the best known maps. */
export async function PlayerCard({ profile: p }: { profile: PublicProfile }) {
  const { t, locale } = await getT();
  const plural = pluralForm(locale, p.analyses);
  const roles = profileRoleList(p.roles);
  // The background is the most played map, so it needs the same consent as the maps row.
  const background = p.maps[0] ? getMapConfig(p.maps[0].map)?.radarImage : undefined;
  const line = (key: string) => p.form.find((m) => m.key === key);
  const lineLabel = (metric: string) => t("progress.chartLabel", { metric, n: p.stats.matches });

  return (
    <header className="border-b border-[var(--border)]">
      <div className="relative overflow-hidden bg-[radial-gradient(60%_160%_at_0%_0%,var(--accent-glow),transparent_70%),linear-gradient(115deg,var(--surface-2),var(--surface-1)_70%)]">
        <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-[var(--accent)]" />
        {background && (
          // eslint-disable-next-line @next/next/no-img-element -- decorative, already a small WebP
          <img
            src={background}
            alt=""
            aria-hidden
            className="pointer-events-none absolute -right-28 -top-10 w-[420px] max-w-none opacity-45 [mask-image:linear-gradient(90deg,transparent,black_70%)] md:-right-16 md:-top-44 md:w-[680px]"
          />
        )}
        <div className="relative grid gap-6 px-5 py-6 md:px-9 md:py-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-8">
          <div className="flex min-w-0 items-center gap-5 md:gap-7">
            <Avatar name={p.name} image={p.image} crosshair={!background}>
              {p.faceitLevel != null && (
                <span
                  role="img"
                  aria-label={t("profile.level", { n: p.faceitLevel })}
                  title={t("profile.level", { n: p.faceitLevel })}
                  className="absolute -bottom-1 -right-1.5 grid h-8 w-8 place-items-center rounded-full border-[3px] border-[var(--surface-1)] bg-[var(--faceit)] font-mono text-sm font-bold text-[var(--on-accent)] md:h-10 md:w-10 md:text-lg"
                >
                  {p.faceitLevel}
                </span>
              )}
            </Avatar>
            <div className="min-w-0">
              <h1
                className={cn(
                  "break-words font-display font-bold tracking-[0.01em] text-[var(--text-primary)]",
                  p.name.length > 18 ? "text-[22px] md:text-[28px]" : p.name.length > 14 ? "text-2xl md:text-[34px]" : "text-[32px] md:text-[46px]",
                  // After the size: tailwind-merge drops a leading that comes before one.
                  "leading-[1.05] md:leading-[1.05]"
                )}
              >
                {/* A long nickname breaks at its own joints first ("Niedzielny_Gracz"). */}
                {p.name.split(/(?<=[_.-])/).map((part, i) => (
                  <Fragment key={i}>
                    {i > 0 && <wbr />}
                    {part}
                  </Fragment>
                ))}
              </h1>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-[13px] text-[var(--text-secondary)]">
                {p.analyses > 0 ? (
                  <span>
                    <span className="font-mono">{p.analyses}</span>{" "}
                    {t(plural === "one" ? "profile.analysedOne" : plural === "few" ? "profile.analysedFew" : "profile.analysedMany")}
                  </span>
                ) : (
                  <span>{t("profile.eyebrow")}</span>
                )}
                {p.faceitNickname && (
                  <span className="min-w-0 break-words">
                    <span aria-hidden className="mr-1.5 inline-block h-2 w-2 rounded-sm bg-[var(--faceit)]" />
                    FACEIT: {p.faceitNickname}
                  </span>
                )}
              </p>
              {roles.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-1.5 md:gap-2">
                  {roles.map(({ side, role }) => (
                    <li key={side ?? "both"}>
                      <RoleTag side={side} role={role} label={capitalize(t(roleKey(role)))} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {p.stats.matches > 0 && (
            <div className="grid grid-cols-[1.5fr_1fr_1fr] gap-x-5 md:grid-cols-[172px_104px_104px] md:gap-x-9">
              <Stat
                label={
                  <>
                    Rating{" "}
                    <span className="lowercase text-[var(--text-tertiary)] max-md:block"><span className="max-md:hidden">· </span><LastMatches t={t} n={p.stats.matches} /></span>
                  </>
                }
                value={formatProgressValue({ unit: "", decimals: 2 }, p.stats.rating)} metric={line("rating")}
                lineLabel={lineLabel("Rating")}
                big
                strong={strongRating(p.stats.rating)}
              />
              <Stat label="ADR" value={formatProgressValue({ unit: "", decimals: 0 }, p.stats.adr)} metric={line("adr")} lineLabel={lineLabel("ADR")} />
              <Stat label="K/D" value={formatProgressValue({ unit: "", decimals: 2 }, p.stats.kd)} metric={line("kd")} lineLabel={lineLabel("K/D")} />
            </div>
          )}
        </div>
      </div>

      {p.maps.length > 0 && (
        <div className="border-t border-[var(--border)] bg-[var(--surface-1)] sm:flex">
          <p className="flex items-baseline gap-2 px-5 pt-2.5 text-xs text-[var(--text-secondary)] sm:shrink-0 sm:flex-col sm:justify-center sm:gap-0.5 sm:border-r sm:border-[var(--border)] sm:pt-0 md:px-9">
            <span className="font-display text-sm font-semibold text-[var(--text-primary)]">{t("profile.maps")}</span>
            <LastMatches t={t} n={p.mapMatches} />
          </p>
          <ul className={cn("grid min-w-0 grow", GRID[p.maps.length])}>
            {p.maps.map((m) => (
              <li
                key={m.map}
                className={cn(
                  "flex min-w-0 items-center gap-3 border-r border-[var(--border)] px-3 py-2.5 last:border-r-0 sm:px-5",
                  p.maps.length > 1 && "max-sm:flex-col max-sm:gap-1 max-sm:px-1.5"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- 160 px WebP thumbnail */}
                <img src={mapThumbUrl(m.map)} alt="" width={44} height={44} className="h-11 w-11 shrink-0 object-contain [filter:brightness(1.5)]" />
                <div className="w-full min-w-0">
                  <div className={cn("flex items-baseline justify-between gap-2", p.maps.length > 1 && "max-sm:flex-col max-sm:items-center max-sm:gap-0")}>
                    <span className="max-w-full truncate font-display text-[15px] font-bold text-[var(--text-primary)] sm:text-[17px]">{mapDisplayName(m.map)}</span>
                    <span className="whitespace-nowrap text-xs text-[var(--text-secondary)]">
                      <span className="font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                        {m.wins}/{m.played}
                      </span>{" "}
                      {t("profile.won")}
                    </span>
                  </div>
                  <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-[var(--surface-3)]">
                    <span className="block h-full bg-[var(--accent-2)]" style={{ width: `${Math.round((m.wins / m.played) * 100)}%` }} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </header>
  );
}

const GRID: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3" };

/** "Ostatnie 10": what the numbers beside it are counted over. */
function LastMatches({ t, n }: { t: TFunction; n: number }) {
  return (
    <span className="whitespace-nowrap">
      {n === 1 ? (
        t("profile.lastOne")
      ) : (
        <>
          {t("profile.lastMany")} <span className="font-mono">{n}</span>
        </>
      )}
    </span>
  );
}

/**
 * Sight around the avatar on a card without the consent for maps. It stays in
 * the gap between the avatar and the name; the wide arcs only go left of it,
 * where there is no text (on a phone the numbers are below, so none there).
 */
function Crosshair() {
  return (
    <svg
      viewBox="-160 -160 320 320"
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-1/2 w-[286%] max-w-none -translate-x-1/2 -translate-y-1/2 text-[var(--accent)]"
      fill="none"
      stroke="currentColor"
    >
      <circle r="70" strokeWidth="1.5" strokeDasharray="3 5" opacity="0.7" />
      <path d="M0 -77v7M0 70v7M-77 0h7M70 0h7" strokeWidth="2.5" />
      <g className="max-md:hidden" opacity="0.3">
        <path d="M0 -108A108 108 0 0 0 0 108" strokeWidth="1.5" />
        <path d="M0 -146A146 146 0 0 0 0 146" strokeWidth="1" strokeDasharray="3 5" />
      </g>
    </svg>
  );
}

function Avatar({ name, image, crosshair, children }: { name: string; image: string | null; crosshair: boolean; children?: ReactNode }) {
  const ring = "shadow-[0_0_0_3px_var(--surface-1),0_0_0_6px_var(--accent)]";
  return (
    <div className="relative h-20 w-20 shrink-0 md:h-28 md:w-28">
      {crosshair && <Crosshair />}
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element -- remote or data-URI avatar, as in UserAvatar
        <img src={image} alt="" className={cn("relative h-full w-full rounded-full object-cover", ring)} />
      ) : (
        <span
          aria-hidden
          className={cn(
            "relative grid h-full w-full place-items-center rounded-full bg-[var(--surface-3)] font-display text-[28px] font-bold text-[var(--accent-hover)] md:text-[40px]",
            ring
          )}
        >
          {initials(name)}
        </span>
      )}
      {children}
    </div>
  );
}

function Stat({
  label,
  value,
  metric,
  lineLabel,
  big = false,
  strong = false,
}: {
  label: ReactNode;
  value: string;
  metric?: PublicFormMetric;
  lineLabel: string;
  big?: boolean;
  /** Worth the lime. */
  strong?: boolean;
}) {
  return (
    // Subgrid: value, label and line sit on the same three rows in every column, whatever their sizes.
    <div className="row-span-3 grid min-w-0 grid-rows-subgrid">
      <p
        className={cn(
          "self-end font-mono font-bold leading-none tracking-[-0.04em] tabular-nums",
          big ? "text-[46px] md:text-[72px]" : "text-[30px] md:text-[42px]",
          strong ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]"
        )}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-[var(--text-secondary)]">{label}</p>
      {metric && <ProfileLine width={big ? 172 : 104} metric={metric} label={lineLabel} best={strong} className="mt-1.5" />}
    </div>
  );
}
