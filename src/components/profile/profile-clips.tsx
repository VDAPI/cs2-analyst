import { highlightTitle } from "@/lib/clips/clip";
import { getT } from "@/lib/i18n/server";
import { clipLength, type PublicClip } from "@/lib/progress/public-profile";
import { profilePath, sharePath } from "@/lib/sharing/share";
import { radarConfigFor } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { ProfileClipList } from "./profile-clip-list";

/**
 * The player's highlights, each through its own public link (read-only, one
 * round). Whose match it is and who plays (SteamID) stays out of the page:
 * the browser gets that from `source` when a clip is played.
 */
export async function ProfileClips({ slug, player, clips }: { slug: string; player: string; clips: PublicClip[] }) {
  const { t } = await getT();
  return (
    <ProfileClipList
      clips={clips.map((c) => {
        const title = highlightTitle(t, c.clip);
        return {
          key: c.token,
          title,
          length: clipLength(c.clip),
          href: sharePath(c.token),
          source: `${profilePath(slug)}/clip/${c.token}`,
          player: {
            mapName: mapDisplayName(c.map),
            mapConfig: radarConfigFor(c.map),
            round: c.round,
            title,
            subtitle: [player, mapDisplayName(c.map), `R${c.round}`].join(" · "),
            clip: c.clip,
            share: c.token,
          },
        };
      })}
    />
  );
}
