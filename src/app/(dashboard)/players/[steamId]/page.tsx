import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { ArrowLeft, ExternalLink, GitCompareArrows } from "lucide-react";
import { InfoPopover, InitialsAvatar, LinkTabs, buttonVariants } from "@/components/ui";
import { authOptions } from "@/lib/auth";
import { form } from "@/lib/findings/player-history";
import { getT } from "@/lib/i18n/server";
import { pluralForm } from "@/lib/i18n/translate";
import { cn } from "@/lib/utils/cn";
import { loadEntries } from "./load";
import { makeNum } from "./num";
import { OpenTabInView } from "./open-tab-in-view";
import { Overview } from "./overview";
import { ratio } from "./profile-stats";
import { ClutchTab, EconomyTab, MapsTab, MatchesTab, StyleTab, UtilityTab, WeaponsTab } from "./tabs";

interface Props {
  params: Promise<{ steamId: string }>;
  searchParams: Promise<{ tab?: string }>;
}

/** Matches the overview and the header cover. */
const WINDOW = 10;

/** Only the open tab is loaded and rendered. */
const TABS = {
  mecze: MatchesTab,
  mapy: MapsTab,
  bronie: WeaponsTab,
  ekonomia: EconomyTab,
  granaty: UtilityTab,
  clutche: ClutchTab,
  styl: StyleTab,
} as const;
type TabKey = keyof typeof TABS;

export default async function PlayerDetailPage({ params, searchParams }: Props) {
  const [{ steamId }, { tab }, session, { t, locale }] = await Promise.all([params, searchParams, getServerSession(authOptions), getT()]);
  const userId = session?.user?.id;
  const entries = userId ? await loadEntries(userId, steamId) : [];
  if (!userId || entries.length === 0) notFound();

  const num = makeNum(locale);
  const name = entries[0].name;
  const recent = entries.slice(0, WINDOW);
  const sum = (f: (e: (typeof recent)[number]) => number) => recent.reduce((s, e) => s + f(e), 0);
  const [kills, deaths, rounds] = [sum((e) => e.kills), sum((e) => e.deaths), sum((e) => e.rounds)];
  const trend = form(recent.map((e) => e.hltvRating).reverse());
  const Tab = tab && tab in TABS ? TABS[tab as TabKey] : null;
  const tabProps = { steamId, userId, t, locale };
  const path = `/players/${steamId}`;
  const steamUrl = `https://steamcommunity.com/profiles/${steamId}`;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 lg:flex-nowrap">
        <div className="flex min-w-0 items-center gap-3 max-lg:flex-1">
          <Link
            href="/players"
            aria-label={t("raport.gracz.back")}
            title={t("raport.gracz.back")}
            className="-ml-2 flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--accent-glow)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Link>
          <InitialsAvatar name={name} size="lg" className="max-sm:hidden" />
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate font-display text-2xl font-bold leading-tight max-sm:text-xl">{name}</h1>
              <InfoPopover label="SteamID">
                SteamID <span className="select-all font-mono">{steamId}</span>
                <a href={steamUrl} target="_blank" rel="noopener noreferrer" className="mt-1 flex h-11 items-center gap-2 text-[var(--accent)] sm:hidden">
                  {t("raport.gracz.steam")} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              </InfoPopover>
            </div>
            <p className="truncate text-[13px] text-[var(--text-secondary)]">
              {t(entries.length > WINDOW ? "raport.gracz.lastOf" : `raport.gracz.matchCount.${pluralForm(locale, entries.length)}`, {
                n: recent.length,
                all: entries.length,
              })}
              {" · "}
              {t(`raport.gracz.rounds.${pluralForm(locale, rounds)}`, { n: rounds })}
            </p>
          </div>
        </div>
        <dl className="flex shrink-0 items-end gap-x-6 max-lg:order-last max-lg:w-full max-sm:justify-between max-sm:gap-x-2">
          <Stat label={t("raport.gracz.rating")} big>{num(sum((e) => e.hltvRating) / recent.length, 2)}</Stat>
          {trend != null && (
            <Stat label={t("raport.gracz.form")} info={t("raport.gracz.formInfo")}>
              <span className={Math.abs(trend) < 0.05 ? undefined : trend > 0 ? "text-[var(--good)]" : "text-[var(--warning)]"}>
                {trend >= 0 ? "+" : "−"}
                {num(Math.abs(trend), 2)}
              </span>
            </Stat>
          )}
          <Stat label="K/D">{num(ratio(kills, deaths) ?? 0, 2)}</Stat>
          <Stat label="ADR">{num(sum((e) => e.adr) / recent.length)}</Stat>
          <Stat label={t("raport.gracz.hsKills")}>{kills ? `${num(sum((e) => e.hsPercent * e.kills) / kills)}%` : "–"}</Stat>
        </dl>
        <div className="flex shrink-0 gap-2 lg:ml-auto">
          <a
            href={steamUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t("raport.gracz.steam")}
            title={t("raport.gracz.steam")}
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "max-sm:hidden")}
          >
            <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
          <Link href={`/compare?p1=${steamId}`} className={cn(buttonVariants({ variant: "secondary" }), "px-3")}>
            <GitCompareArrows className="h-4 w-4" aria-hidden />
            <span className="max-sm:sr-only">{t("raport.gracz.compare")}</span>
          </Link>
        </div>
      </header>

      <OpenTabInView tab={tab ?? ""}>
        <LinkTabs
          label={t("raport.gracz.tabsLabel")}
          items={[
            { href: path, label: t("raport.gracz.tabs.przeglad"), active: !Tab },
            ...(Object.keys(TABS) as TabKey[]).map((key) => ({
              href: `${path}?tab=${key}`,
              label: t(`raport.gracz.tabs.${key}`),
              active: tab === key,
            })),
          ]}
        />
      </OpenTabInView>

      {Tab ? <Tab entries={entries} {...tabProps} /> : <Overview entries={recent} {...tabProps} />}
    </div>
  );
}

function Stat({ label, info, big, children }: { label: string; info?: string; big?: boolean; children: ReactNode }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 whitespace-nowrap text-xs text-[var(--text-tertiary)]">
        {label}
        {info && <InfoPopover label={label} className="-my-1">{info}</InfoPopover>}
      </dt>
      <dd className={cn("font-mono font-semibold leading-none tabular-nums", big ? "text-[34px] tracking-[-0.03em]" : "pb-[3px] text-xl")}>{children}</dd>
    </div>
  );
}
