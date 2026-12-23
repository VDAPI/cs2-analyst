import type { Metadata } from "next";
import Link from "next/link";
import { getServerSession } from "next-auth";
import { ArrowRight, Crosshair, Upload } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { formatMoney, MONTHLY_PRICE, TEAM_SEATS } from "@/lib/billing/prices";
import { PAID_TEAM_LIMITS } from "@/lib/billing/team-access";
import { countText } from "@/components/billing/plan-copy";
import type { Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";
import type { MessageKey, TFunction } from "@/lib/i18n/translate";
import { PLAN_LIMITS } from "@/lib/limits";
import { HeroRunners } from "@/components/landing/hero-runners";
import { SampleMatch } from "@/components/landing/sample-match";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("landing.metaTitle"), description: t("landing.metaDescription") };
}

/** Same edges for every row of the page, the product frame included. */
const WIDTH = "mx-auto w-full max-w-[1440px] px-4 sm:px-6";
const TEXT_LINK =
  "inline-flex min-h-11 items-center rounded-md underline-offset-4 hover:text-[var(--text-primary)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]";

export default async function HomePage() {
  const [session, { t, locale }] = await Promise.all([getServerSession(authOptions), getT()]);

  const upload = "/upload?tab=file";
  const uploadHref = session?.user ? upload : `/register?callbackUrl=${encodeURIComponent(upload)}`;

  return (
    <div className="min-h-dvh overflow-x-clip bg-[var(--canvas)] text-[var(--text-primary)]">
      <LandingHeader signedIn={Boolean(session?.user)} t={t} />

      <main>
        <section
          aria-labelledby="hero-title"
          className="relative isolate flex min-h-[456px] items-end overflow-hidden bg-[radial-gradient(110%_90%_at_72%_10%,var(--accent-muted),transparent_70%)] pb-24 pt-32 md:min-h-[394px] md:items-center md:pb-[104px] md:pt-5"
        >
          <HeroRunners className="absolute inset-0 -z-20 block h-full w-full" />
          {/* Keeps the copy readable over the runners and lets them fade out behind the product frame. */}
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,var(--canvas)_50%,transparent_82%)] md:bg-[linear-gradient(0deg,var(--canvas)_4%,transparent_34%),linear-gradient(90deg,var(--canvas)_28%,color-mix(in_srgb,var(--canvas)_78%,transparent)_42%,transparent_66%)]"
          />
          <div className={WIDTH}>
            <h1
              id="hero-title"
              className="font-display text-[clamp(2.4rem,10.8vw,2.75rem)] font-bold leading-[0.98] tracking-tight sm:text-6xl"
            >
              <span className="block">{t("landing.titleA")}</span>
              <span className="block">{t("landing.titleB")}</span>
            </h1>
            <p className="mt-4 text-base text-[var(--text-secondary)] sm:text-lg">
              <span className="inline-block">{t("landing.lead")}</span> <span className="inline-block">{t("landing.leadFor")}</span>
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:flex">
              <Link href={uploadHref} className={cn(buttonVariants({ variant: "cta", size: "lg" }), "max-sm:px-3")}>
                <Upload aria-hidden className="h-4 w-4" />
                {t("landing.upload")}
              </Link>
              <Link
                href="/demo"
                className={cn(
                  buttonVariants({ variant: "secondary", size: "lg" }),
                  "bg-[var(--surface-1)] text-[var(--text-primary)] max-sm:px-3"
                )}
              >
                {t("landing.seeExample")}
              </Link>
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-[var(--text-secondary)]">
              <span>
                <span className="font-mono text-[var(--text-primary)]">{PLAN_LIMITS.FREE.monthlyDemos}</span> {t("landing.freeLine")}
              </span>
              <span aria-hidden className="text-[var(--text-tertiary)]">·</span>
              <Link href="/settings" className={cn(TEXT_LINK, "underline decoration-[var(--text-tertiary)]")}>
                {t("landing.linkFaceit")}
              </Link>
            </p>
          </div>
        </section>

        <section aria-label={t("landing.sample.badge")} className={cn(WIDTH, "relative -mt-20 md:-mt-24")}>
          <SampleMatch />
        </section>

        <div className={cn(WIDTH, "mt-16 md:mt-24")}>
          <div className="grid border-y border-[var(--border)] md:grid-cols-2 md:divide-x md:divide-[var(--border)]">
            <Offer id="team" title={t("landing.teamTitle")} rows={TEAM_ROWS} t={t} className="md:pr-10" />
            <Offer id="player" title={t("landing.playerTitle")} rows={PLAYER_ROWS} t={t} className="max-md:border-t max-md:border-[var(--border)] md:pl-10" />
          </div>
          <Prices t={t} locale={locale} />
        </div>

        <section aria-labelledby="faq-title" className={cn(WIDTH, "py-16 md:py-20")}>
          <h2 id="faq-title" className="font-display text-2xl font-bold sm:text-3xl">
            {t("landing.faqTitle")}
          </h2>
          <dl className="mt-4 divide-y divide-[var(--border)]">
            {FAQ.map(([q, a]) => (
              <div key={q} className="grid gap-x-10 gap-y-1 py-3.5 md:grid-cols-2 md:gap-x-20">
                <dt className="font-semibold">{t(q)}</dt>
                <dd className="text-[var(--text-secondary)]">{t(a)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t border-[var(--border)] pb-[env(safe-area-inset-bottom)]">
        <div className={cn(WIDTH, "flex flex-wrap items-center gap-x-8 gap-y-2 py-6 text-sm text-[var(--text-secondary)]")}>
          <p className="grow text-[13px] text-[var(--text-tertiary)]">
            CS2 Analyst &copy; <span className="font-mono">{new Date().getFullYear()}</span>. {t("landing.disclaimer")}
          </p>
          <nav aria-label={t("landing.documents")} className="flex flex-wrap gap-x-6">
            <Link href="/pricing" className={TEXT_LINK}>{t("landing.pricing")}</Link>
            <Link href="/privacy" className={TEXT_LINK}>{t("landing.privacy")}</Link>
            <Link href="/terms" className={TEXT_LINK}>{t("landing.terms")}</Link>
          </nav>
          <LanguageSwitcher className="md:hidden" />
        </div>
      </footer>
    </div>
  );
}

function LandingHeader({ signedIn, t }: { signedIn: boolean; t: TFunction }) {
  const small = "pointer-coarse:min-h-11";
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--glass-bg)] backdrop-blur-md">
      <div className={cn(WIDTH, "flex h-16 items-center gap-3")}>
        <Link href="/" aria-label={t("landing.home")} className="flex min-h-11 min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]">
            <Crosshair aria-hidden className="h-4 w-4 text-[var(--on-accent)]" strokeWidth={2.5} />
          </span>
          <span className="truncate font-display text-base font-bold tracking-wide">CS2 Analyst</span>
        </Link>
        <nav aria-label={t("landing.links")} className="ml-6 hidden items-center text-sm text-[var(--text-secondary)] md:flex">
          <Link href="/pricing" className={TEXT_LINK}>{t("landing.pricing")}</Link>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <LanguageSwitcher size="sm" className="mr-2 max-md:hidden" />
          {signedIn ? (
            <Link href="/matches" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), small)}>
              {t("landing.myMatches")}
            </Link>
          ) : (
            <>
              <Link href="/login" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), small, "text-[var(--text-secondary)] max-md:px-2")}>
                {t("landing.signIn")}
              </Link>
              <Link href="/register" className={cn(buttonVariants({ variant: "secondary", size: "sm" }), small)}>
                {t("landing.signUp")}
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

type Row = readonly [title: MessageKey, note: MessageKey];

/** Only what exists: /team, /matches/[id]/team, /team/[id]/rivals + /scouting, /team/[id]/boards. */
const TEAM_ROWS: Row[] = [
  ["landing.team.matches", "landing.team.matchesNote"],
  ["landing.team.tactics", "landing.team.tacticsNote"],
  ["landing.team.rivals", "landing.team.rivalsNote"],
  ["landing.team.board", "landing.team.boardNote"],
];

/** /report, /play-like-pro, /coach, /lineups. */
const PLAYER_ROWS: Row[] = [
  ["landing.player.mistakes", "landing.player.mistakesNote"],
  ["landing.player.pro", "landing.player.proNote"],
  ["landing.player.plan", "landing.player.planNote"],
  ["landing.player.lineups", "landing.player.lineupsNote"],
];

const FAQ: Row[] = [
  ["landing.faq.demosQ", "landing.faq.demosA"],
  ["landing.faq.fileQ", "landing.faq.fileA"],
  ["landing.faq.faceitQ", "landing.faq.faceitA"],
  ["landing.faq.judgeQ", "landing.faq.judgeA"],
];

function Offer({ id, title, rows, t, className }: { id: string; title: string; rows: Row[]; t: TFunction; className?: string }) {
  return (
    <section aria-labelledby={`${id}-title`} className={cn("py-8 md:py-10", className)}>
      <h2 id={`${id}-title`} className="font-display text-2xl font-bold sm:text-3xl">
        {title}
      </h2>
      <ul className="mt-4 divide-y divide-[var(--border)]">
        {rows.map(([name, note]) => (
          <li key={name} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-3">
            <span className="font-display text-lg font-semibold">{t(name)}</span>
            <span className="text-sm text-[var(--text-secondary)]">{t(note)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One line: what each plan costs and how much it analyses. */
function Prices({ t, locale }: { t: TFunction; locale: Locale }) {
  const demos = (n: number) => countText(t, locale, "analyses", n);
  const plans = [
    { name: t("billing.planFree"), price: formatMoney(0), monthly: false, note: demos(PLAN_LIMITS.FREE.monthlyDemos) },
    { name: t("billing.planPro"), price: formatMoney(MONTHLY_PRICE.PRO), monthly: true, note: demos(PLAN_LIMITS.PRO.monthlyDemos) },
    {
      name: t("billing.planTeam"),
      price: formatMoney(MONTHLY_PRICE.TEAM),
      monthly: true,
      // Only the payer has no analysis limit, so the line names what the whole team gets.
      note: `${t("landing.seats", { n: TEAM_SEATS })}, ${countText(t, locale, "rivals", PAID_TEAM_LIMITS.rivals)}`,
    },
  ];
  return (
    <section aria-label={t("landing.pricing")} className="flex flex-col border-b border-[var(--border)] lg:flex-row lg:items-center lg:gap-10 lg:py-3">
      <ul className="contents">
        {plans.map((p) => (
          <li key={p.name} className="flex flex-wrap items-baseline gap-x-2.5 border-b border-[var(--border)] py-3 lg:border-b-0">
            <span className="font-display font-semibold">{p.name}</span>
            <span>
              <span className="font-mono text-lg font-semibold tabular-nums">{p.price}</span>
              {p.monthly && <span className="text-sm text-[var(--text-secondary)]"> {t("billing.perMonth")}</span>}
            </span>
            <span className="text-sm text-[var(--text-secondary)]">{p.note}</span>
          </li>
        ))}
      </ul>
      <Link href="/pricing" className={cn(TEXT_LINK, "gap-1.5 text-sm font-semibold text-[var(--accent-hover)] lg:ml-auto")}>
        {t("landing.allPrices")}
        <ArrowRight aria-hidden className="h-4 w-4" />
      </Link>
    </section>
  );
}
