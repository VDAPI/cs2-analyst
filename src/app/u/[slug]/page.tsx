import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { TrendingUp } from "lucide-react";
import { EmptyState, buttonVariants } from "@/components/ui";
import { PlayerCard } from "@/components/profile/player-card";
import { ProfileAim } from "@/components/profile/profile-aim";
import { ProfileBadges } from "@/components/profile/profile-badges";
import { ProfileClips } from "@/components/profile/profile-clips";
import { ProfileMatches } from "@/components/profile/profile-matches";
import { PanelGroup, Studio, StudioColumns } from "@/components/studio";
import { PublicShell } from "@/components/share/public-shell";
import { authOptions } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { createT } from "@/lib/i18n/translate";
import { formatProgressValue } from "@/lib/progress/format";
import { capitalize, emptyProfileOwner, loadPublicProfile, profileRoleList } from "@/lib/progress/public-profile";
import { roleKey } from "@/lib/roles/view";
import { mapDisplayName } from "@/lib/utils/mapNames";

/** On the card itself, each with its line; the rest of the form has its own panel. */
const CARD_METRICS = ["rating", "adr", "kd"];

interface Props {
  params: Promise<{ slug: string }>;
}

/** What Discord shows above the image: only what the player agreed to show, in their language, as the image. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const profile = await loadPublicProfile(slug);
  if (!profile) return { title: "CS2 Analyst", robots: { index: false } };
  const t = createT(profile.locale);
  const roles = profileRoleList(profile.roles).map((r) => capitalize(t(roleKey(r.role))));
  const title = `${profile.name} · ${roles.join(" / ") || t("profile.eyebrow")}`;
  const { rating, adr, kd } = profile.stats;
  const description =
    profile.maps.map((m) => mapDisplayName(m.map)).join(", ") ||
    [
      ["Rating", rating, 2] as const,
      ["ADR", adr, 0] as const,
      ["K/D", kd, 2] as const,
    ]
      .flatMap(([label, value, decimals]) => (value == null ? [] : [`${label} ${formatProgressValue({ unit: "", decimals }, value)}`]))
      .join(" · ") ||
    t("profile.eyebrow");
  return {
    title: `${title} — CS2 Analyst`,
    description,
    robots: { index: false, follow: false },
    openGraph: { type: "profile", siteName: "CS2 Analyst", title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Public player profile (S16): opt-in from Settings, each extra (role, level, maps, clips) with its own switch. */
export default async function PublicProfilePage({ params }: Props) {
  const { slug } = await params;
  const profile = await loadPublicProfile(slug);
  if (!profile) notFound();

  const aimed = profile.form.filter((m) => !CARD_METRICS.includes(m.key));
  const matches = profile.matches.length > 0 && { id: "profile.matches", panel: <ProfileMatches key="matches" matches={profile.matches} /> };
  const aim = aimed.length > 0 && { id: "profile.aim", panel: <ProfileAim key="aim" metrics={aimed} /> };
  const badges = profile.badges.length > 0 && { id: "profile.badges", panel: <ProfileBadges key="badges" badges={profile.badges} /> };
  const clips = profile.clips.length > 0 && { id: "profile.clips", panel: <ProfileClips key="clips" slug={profile.slug} player={profile.name} clips={profile.clips} /> };
  // The badges go where they leave both columns about equally tall.
  const left = [matches, clips && badges].filter((x) => x !== false);
  const right = [clips, aim, !clips && badges].filter((x) => x !== false);

  return (
    <PublicShell>
      <Studio inset>
        <PlayerCard profile={profile} />
        {left.length === 0 ? (
          <EmptyProfile slug={profile.slug} />
        ) : right.length > 0 ? (
          <StudioColumns
            left={{ panels: left.map((x) => x.id), content: left.map((x) => x.panel) }}
            right={{ panels: right.map((x) => x.id), content: right.map((x) => x.panel) }}
            // On a phone the clip comes right after the card.
            className={
              clips
                ? "@max-[60rem]/studio:[&>div:first-child]:border-b-0 @max-[60rem]/studio:[&>div:last-child]:order-first @max-[60rem]/studio:[&>div:last-child]:border-b @max-[60rem]/studio:[&>div:last-child]:border-[var(--border)]"
                : undefined
            }
          />
        ) : (
          <PanelGroup panels={left.map((x) => x.id)}>{left.map((x) => x.panel)}</PanelGroup>
        )}
      </Studio>
    </PublicShell>
  );
}

/** One sentence for a guest; the owner also gets the next step. */
async function EmptyProfile({ slug }: { slug: string }) {
  const [{ t }, session] = await Promise.all([getT(), getServerSession(authOptions)]);
  const owner = await emptyProfileOwner(slug, session?.user?.id);
  return (
    <EmptyState
      icon={TrendingUp}
      className="rounded-none border-0 bg-transparent sm:py-14"
      title={t(!owner ? "profile.empty" : owner.linked ? "profile.emptyOwn" : "profile.emptyUnlinked")}
      action={
        owner && (
          <Link href={owner.linked ? "/upload" : "/settings"} className={buttonVariants({ variant: "primary" })}>
            {t(owner.linked ? "addMatches.title" : "profile.linkAccount")}
          </Link>
        )
      }
    />
  );
}
