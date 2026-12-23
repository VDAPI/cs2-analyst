import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { getT } from "@/lib/i18n/server";
import { formatShortDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { fmtNumber, matchesLabel } from "./compare-ui";
import { loadPlayers } from "./load";
import { PlayerSelector } from "./player-selector";

export default async function ComparePage({
  searchParams,
}: {
  searchParams: Promise<{ p1?: string; p2?: string }>;
}) {
  const { p1, p2 } = await searchParams;
  const { t, locale } = await getT();
  const session = await getServerSession(authOptions);
  const { players, me } = session?.user?.id
    ? await loadPlayers(session.user)
    : { players: [], me: null };
  const known = (id: string | null | undefined) => (players.some((p) => p.steamId === id) ? id! : null);
  // Nobody named in the link: most people compare themselves with someone.
  const first = known(p1) ?? (p1 || p2 ? null : me);

  return (
    <div className="space-y-4">
      <PageHeader title={t("raport.porownanie.pickTitle")} />
      <PlayerSelector
        key={`${first}-${p2}`}
        initial={[first, known(p2)]}
        players={players.map((p) => ({
          steamId: p.steamId,
          name: p.name,
          matches: matchesLabel(t, locale, p.matches),
          rating: fmtNumber(locale, p.rating, 2),
          kd: fmtNumber(locale, p.kd, 2),
          seen: `${mapDisplayName(p.map)}, ${formatShortDate(p.date)}`,
        }))}
      />
    </div>
  );
}
