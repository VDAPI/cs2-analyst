import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { ChevronRight, Clapperboard, Upload } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { Studio, StudioHeader } from "@/components/studio";
import { EmptyState, PageHeader, buttonVariants } from "@/components/ui";
import { ClipsView } from "@/components/clips/clips-view";
import { CLIP_SCOPES, loadClips, type ClipScope } from "@/lib/clips/load";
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
 * or everyone. `?match=` narrows it to one match.
 */
export default async function ClipsPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const query = await searchParams;
  // The mistakes tab is gone (they are in the report): old links land on the plays.
  if (query.tab) redirect(clipsHref(null, query.match));
  const { t } = await getT();
  const scope = CLIP_SCOPES.find((s) => s === query.scope) ?? null;

  let data = await loadClips(prisma, { userId: session.user.id, scope, matchId: query.match });
  const inMatch = query.match != null && data != null;
  // A match that isn't theirs, or is gone: everything instead of an error.
  if (query.match && !data) data = await loadClips(prisma, { userId: session.user.id, scope });

  if (!data) {
    return (
      <div className="space-y-4">
        <PageHeader title={t("replay2d.moments.title")} />
        <EmptyState
          icon={Clapperboard}
          title={t("replay2d.moments.empty")}
          description={t("replay2d.moments.emptyBody")}
          action={
            <Link href="/upload" className={buttonVariants({ variant: "cta" })}>
              <Upload className="h-4 w-4" aria-hidden />
              {t("progress.upload")}
            </Link>
          }
        />
      </div>
    );
  }

  const matches = data.matches.filter((m) => m.highlights.length > 0);
  const maps = Object.fromEntries(matches.map((m) => [m.map, reportClipContext(m.id, m.map).mapConfig]));
  const one = inMatch ? data.matches[0] : null;

  return (
    // The strip of the scrolled-away player is `fixed`; a size container would hold it in.
    <Studio className="[container-type:normal]!">
      <StudioHeader
        title={t("replay2d.moments.title")}
        meta={
          <>
            {one?.uploaded && (
              <Link href={`/matches/${one.id}`} className="hidden min-h-10 items-center sm:flex hover:text-[var(--text-primary)]">
                {mapDisplayName(one.map)} <span className="ml-1.5 font-mono">{one.score.join(":")}</span>
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Link>
            )}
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
      {matches.length === 0 ? (
        <EmptyState icon={Clapperboard} title={t("replay2d.moments.none")} description={t("replay2d.moments.noneBody")} />
      ) : (
        <ClipsView key={`${data.scope}-${one?.id ?? ""}`} matches={matches} maps={maps} />
      )}
    </Studio>
  );
}
