import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Clapperboard, Upload, X } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { Studio, StudioHeader } from "@/components/studio";
import { EmptyState, PageHeader, buttonVariants } from "@/components/ui";
import { HeaderCount } from "@/components/admin/header-count";
import { ClipsView } from "@/components/clips/clips-view";
import { CLIPS_MATCHES, CLIP_SCOPES, loadClips, type ClipScope } from "@/lib/clips/load";
import { pluralForm } from "@/lib/i18n/format";
import { reportClipContext } from "@/lib/findings/player-report";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";

interface Props {
  searchParams: Promise<{ scope?: string; match?: string; tab?: string }>;
}

const clipsHref = (scope: ClipScope | null, match: string | undefined) => {
  const q = new URLSearchParams();
  if (scope) q.set("scope", scope);
  if (match) q.set("match", match);
  return q.size > 0 ? `/clips?${q}` : "/clips";
};

/**
 * "Akcje" (S25, redesigned): the best plays of the latest matches (won
 * clutches and retakes, multi-kills) as 2D clips, for the team, the player
 * or everyone. `?match=` narrows it to one match, `?play=` is the picked play
 * (`ClipsView`).
 */
export default async function ClipsPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const query = await searchParams;
  // The mistakes tab is gone (they are in the report): old links land on the plays.
  if (query.tab) redirect(clipsHref(null, query.match));
  const { t, locale } = await getT();
  const scope = CLIP_SCOPES.find((s) => s === query.scope) ?? null;

  let data = await loadClips(prisma, { userId: session.user.id, scope, matchId: query.match });
  const inMatch = query.match != null && data != null;
  // A match that isn't theirs, or is gone: everything instead of an error.
  if (query.match && !data) data = await loadClips(prisma, { userId: session.user.id, scope });

  const addMatches = (
    <Link href="/upload" className={buttonVariants({ variant: "cta" })}>
      <Upload className="h-4 w-4" aria-hidden />
      {t("progress.upload")}
    </Link>
  );
  if (!data) {
    return (
      <div className="space-y-4">
        <PageHeader title={t("replay2d.moments.title")} />
        <EmptyState
          icon={Clapperboard}
          title={t("replay2d.moments.empty")}
          description={t("replay2d.moments.emptyBody")}
          action={addMatches}
        />
      </div>
    );
  }

  const matches = data.matches.filter((m) => m.highlights.length > 0);
  const count = matches.reduce((n, m) => n + m.highlights.length, 0);
  const maps = Object.fromEntries(matches.map((m) => [m.map, reportClipContext(m.id, m.map).mapConfig]));
  /** Older matches were left out: the number is not all there is. */
  const latest = data.more ? t("replay2d.moments.latest", { n: CLIPS_MATCHES }) : undefined;
  const one = inMatch ? data.matches[0] : null;
  const everything = clipsHref(query.scope ? data.scope : null, undefined);
  const oneName = one && (
    <>
      {mapDisplayName(one.map)} <span className="ml-1.5 font-mono tabular-nums">{one.score.join(":")}</span>
    </>
  );
  /** "Mirage 13:8 ×": the list is about one match, and the way out of it. */
  const filter = one && (
    <span className="flex h-9 w-fit items-center rounded-lg border border-[var(--border-active)] bg-[var(--accent-muted)] text-sm text-[var(--text-primary)] pointer-coarse:h-11">
      {one.uploaded ? (
        <Link href={`/matches/${one.id}`} className="flex h-full items-center pl-3 pr-2 hover:underline">
          {oneName}
        </Link>
      ) : (
        <span className="pl-3 pr-2">{oneName}</span>
      )}
      <Link
        href={everything}
        aria-label={t("replay2d.moments.allMatches")}
        title={t("replay2d.moments.allMatches")}
        className="flex h-full w-9 items-center justify-center border-l border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] pointer-coarse:w-11"
      >
        <X className="h-4 w-4" aria-hidden />
      </Link>
    </span>
  );
  /** Nothing here: the one thing that can change it. Without a picked scope every one of them was tried. */
  const wayOn = one ? { href: everything, label: t("replay2d.moments.allMatches") } : query.scope && data.scope !== "all" ? { href: clipsHref("all", undefined), label: t("replay2d.moments.everyone") } : null;

  return (
    // The strip of the scrolled-away player is `fixed`; a size container would hold it in.
    <Studio className="flex flex-col [container-type:normal]! md:-mb-6 md:min-h-[calc(100dvh-var(--topbar-height))] lg:min-h-dvh">
      <div className="@container/studio">
        <StudioHeader
          title={
            <>
              {t("replay2d.moments.title")}
              {/* On a phone the number stands by the title: a row of its own would push the clip down. */}
              {count > 0 && <span className="ml-2 font-mono tabular-nums @[45rem]/studio:hidden">{count}</span>}
              {latest && count > 0 && <span className="block font-sans text-xs font-normal normal-case tracking-normal text-[var(--text-secondary)] @[45rem]/studio:hidden">{latest}</span>}
            </>
          }
          center={count > 0 && <div className="hidden @[45rem]/studio:block"><HeaderCount n={count} label={t(`replay2d.moments.count.${pluralForm(locale, count)}`)} hint={latest} /></div>}
          meta={
            <>
              {filter && <div className="max-sm:hidden">{filter}</div>}
              {data.scopes.length > 1 && (
                <nav aria-label={t("replay2d.moments.scopeLabel")} className="flex">
                  {data.scopes.map((s) => (
                    <Link
                      key={s}
                      href={clipsHref(s, inMatch ? query.match : undefined)}
                      aria-current={s === data.scope ? "page" : undefined}
                      className={cn(
                        "flex h-11 items-center border-b-2 px-2.5 text-sm transition-colors md:px-3.5",
                        s === data.scope
                          ? "border-[var(--accent)] text-[var(--text-primary)]"
                          : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      )}
                    >
                      {t(`replay2d.moments.scope.${s}`)}
                    </Link>
                  ))}
                </nav>
              )}
            </>
          }
        />
      </div>
      {filter && <div className="border-b border-[var(--border)] px-3 py-1.5 sm:hidden">{filter}</div>}
      {matches.length === 0 ? (
        <div className="p-4 sm:p-5">
          <EmptyState
            icon={Clapperboard}
            title={t("replay2d.moments.none")}
            description={t("replay2d.moments.noneBody")}
            action={
              wayOn ? (
                <Link href={wayOn.href} className={buttonVariants({ variant: "primary" })}>
                  {wayOn.label}
                </Link>
              ) : (
                addMatches
              )
            }
          />
        </div>
      ) : (
        <ClipsView key={`${data.scope}-${one?.id ?? ""}`} matches={matches} maps={maps} only={one != null} />
      )}
    </Studio>
  );
}
