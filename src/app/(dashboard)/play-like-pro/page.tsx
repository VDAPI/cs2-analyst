import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { Swords } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { Badge, buttonVariants, EmptyState, InfoPopover, LinkTabs } from "@/components/ui";
import { Studio, StudioHeader } from "@/components/studio";
import { PlayFilters, type VsMode } from "@/components/roles/play-filters";
import { VsProCompare } from "@/components/roles/vs-pro-compare";
import { compareIn, playerTooFew, type VsContext } from "@/components/roles/vs-pro-context";
import { shortRank } from "@/components/roles/vs-pro-labels";
import { MonoNumbers } from "@/components/roles/vs-pro-mono";
import { VsProNormsTab } from "@/components/roles/vs-pro-norms-tab";
import { VsProRoles } from "@/components/roles/vs-pro-roles";
import { getT } from "@/lib/i18n/server";
import { pluralForm, type MessageKey } from "@/lib/i18n/translate";
import { medianByMetric, rankBucket, rolePool, type NormSide } from "@/lib/norms/norms";
import { getNormTable } from "@/lib/norms/persist";
import { normIndex, playerMaps, playerSamples, poolProfiles, proPool, proSamples, type RoleSample } from "@/lib/roles/persist";
import { ROLE_METRICS, roleCounts, roleKey } from "@/lib/roles/view";
import { listedMetrics, levelScore, mainPool, MIN_JUDGED_MATCHES, MIN_VS_MATCHES, poolOnMap, poolSample, vsNorm, withoutVerdicts } from "@/lib/roles/vs-pro";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { radarConfigFor } from "@/lib/utils/maps";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("vsPro.title") };
}

/** How many of the player's latest matches "Ty" is the median of. */
const YOUR_MATCHES = 10;

/** "" is the comparison itself. */
const TABS = ["", "normy", "role"] as const;
type Tab = (typeof TABS)[number];

interface Props {
  searchParams: Promise<{ map?: string; side?: string; vs?: string; pro?: string; rank?: string; tab?: string }>;
}

interface Notice {
  text: string;
  href?: string;
  action?: string;
}

/** Metric rows of one side filter, plus the side rows that carry the profiles ("all" rows have none); the roles tab needs only the first. */
async function loadSides(side: NormSide, withProfiles: boolean, load: (side: NormSide) => Promise<RoleSample[]>) {
  const [rows, ...sided] = await Promise.all(side === "all" && withProfiles ? [load("all"), load("T"), load("CT")] : [load(side)]);
  return { rows, sides: side === "all" ? sided.flat() : rows };
}

export default async function VsProPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const steamId = session.user.steamId ?? null;
  const [{ t, locale }, sp] = await Promise.all([getT(), searchParams]);
  const tab: Tab = TABS.find((k) => k === sp.tab) ?? "";
  const hrefWith = (patch: Partial<Record<"map" | "side" | "tab" | "vs", string>>) => {
    const next = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""));
    return `/play-like-pro${next.size > 0 ? `?${next}` : ""}`;
  };
  const count = (key: "matches" | "demos" | "results", n: number) => t(`vsPro.${key}.${pluralForm(locale, n)}`, { n });

  const [{ players, demos }, index, user, myMaps, myRank] = await Promise.all([
    proPool(prisma),
    normIndex(prisma),
    prisma.user.findUnique({ where: { id: userId }, select: { favoriteProSteamId: true } }),
    steamId ? playerMaps(prisma, userId, steamId) : [],
    steamId
      ? prisma.matchPlayer.findFirst({
          where: { steamId, rankType: { not: null }, match: { upload: { kind: "PLAYER", userId } } },
          orderBy: { match: { date: "desc" } },
          select: { rankType: true, rankValue: true },
        })
      : null,
  ]);

  // ─── Filters ───────────────────────────────────────────
  const side: NormSide = sp.side === "CT" || sp.side === "T" ? sp.side : "all";
  const maps = new Set([...myMaps, ...index.maps, ...players.flatMap((p) => p.maps)]);
  // A known map stays selected even without data: the screen says so instead of switching maps.
  const map = sp.map && (maps.has(sp.map) || radarConfigFor(sp.map)) ? sp.map : "all";
  if (map !== "all") maps.add(map);

  const ownRank = myRank ? rankBucket(myRank.rankType, myRank.rankValue) : null;
  const ranks = [...new Set([...index.ranks, ...(ownRank ? [ownRank] : [])])].sort(compareRanks);
  const rank = sp.rank && (sp.rank === "all" || ranks.includes(sp.rank)) ? sp.rank : (ownRank ?? "all");

  const favorite = players.find((p) => p.steamId === user?.favoriteProSteamId) ?? null;
  const picked = players.find((p) => p.steamId === sp.pro) ?? favorite;
  const hasPros = players.length > 0;
  // The roles tab always compares with pros; the choice of the other tabs waits in the address.
  let vs: VsMode = hasPros ? "pro" : "rank";
  if (tab === "role") vs = "pro";
  else if (sp.vs === "rank") vs = "rank";
  else if (picked && (sp.vs === "player" || (!sp.vs && sp.pro === picked.steamId))) vs = "player";
  const chosen = vs === "player" ? picked : null;

  // ─── Samples ───────────────────────────────────────────
  const withProfiles = tab !== "role";
  const [mine, theirs] = await Promise.all([
    steamId
      ? loadSides(side, withProfiles, (s) => playerSamples(prisma, { userId, steamId, side: s, map, take: YOUR_MATCHES }))
      : { rows: [], sides: [] },
    chosen ? loadSides(side, withProfiles, (s) => proSamples(prisma, { steamId: chosen.steamId, side: s, map })) : null,
  ]);
  const myRoles = roleCounts(mine.rows.map((r) => r.role));
  const role = myRoles[0]?.role ?? null;

  // ─── Pools ─────────────────────────────────────────────
  const where = { map, side };
  const proPools = [...(role ? [rolePool(role)] : []), "pro"];
  const tablePools = new Set([...proPools, ...(tab === "role" ? myRoles.map((r) => rolePool(r.role)) : []), "all", rank]);
  const table = await getNormTable(prisma, { pools: [...tablePools], map });
  // Every role on the roles tab has a pool of its own, so its header names all pros.
  const proMain = tab === "role" ? "pro" : mainPool(table, proPools, where);
  /** Pools behind the comparison (the header names the first), and behind the other norm column. */
  const proOrder = proMain === "pro" ? ["pro"] : proPools;
  const [pools, otherPools] = vs === "rank" ? [[rank], proOrder] : [proOrder, [rank]];
  const refPool = mainPool(table, pools, where) ?? pools[0];
  const onMap = poolOnMap(table, refPool, where);
  // The timing norms can rest on a few more results than any metric (somebody may never fire): the header names the biggest sample on the screen.
  const timing = await poolProfiles(prisma, { pool: refPool, ...where });
  const timed = timing?.map === (onMap ? map : "all") ? new Set(timing.profiles.map((p) => p.match)).size : 0;
  const poolResults = Math.max(poolSample(table, refPool, where), timed);

  // ─── Names ─────────────────────────────────────────────
  const rankName = shortRank(t, rank);
  const proName = proMain && proMain !== "pro" && role ? t("vsPro.proRole", { role: t(roleKey(role)) }) : t("vsPro.pro");
  const themName = chosen?.name ?? (vs === "rank" ? rankName : proName);
  const mapName = map === "all" ? t("vsPro.allMaps") : mapDisplayName(map);

  const theirMatches = theirs?.rows.length ?? 0;
  const base: Omit<VsContext, "thin"> = {
    t, map, side, vs, refPool, onMap, rankName, themName,
    otherPool: otherPools[0],
    norm: (metric, situation) => vsNorm(table, pools, metric, { ...where, situation }),
    otherNorm: (metric, situation) => vsNorm(table, otherPools, metric, { ...where, situation }),
    themShort: vs === "pro" ? t("vsPro.pro") : themName,
    you: medianByMetric(mine.rows.map((r) => r.metrics)),
    yourMatches: mine.rows.length,
    yourSides: mine.sides,
    player: chosen && theirs ? { name: chosen.name, matches: theirMatches, medians: medianByMetric(theirs.rows.map((r) => r.metrics)), sides: theirs.sides } : null,
  };

  // ─── The headline ──────────────────────────────────────
  const compared = [
    ...listedMetrics().map((metric) => compareIn(base, metric)),
    ...(role ? ROLE_METRICS[role].filter((m) => m.situation !== "all").map((m) => compareIn(base, m.metric, m.situation)) : []),
  ];
  const anyNorm = compared.some((r) => r?.norm != null);
  const score = levelScore(compared.filter((r) => r?.situation === "all"));
  const poolLabel = count("results", poolResults);
  const c: VsContext = { ...base, thin: score == null };
  /** The short side of a small sample: the player, the picked pro, else the pool. */
  const short = [mine.rows.length, ...(chosen ? [theirMatches] : [])].find((n) => n < MIN_JUDGED_MATCHES);
  const sampleLabel = short != null ? count("matches", short) : poolLabel;
  /** One mark for a comparison nobody can judge yet, whichever side is short. */
  const small = !score && mine.rows.length > 0 && (anyNorm || playerTooFew(c));

  // ─── One notice at most ────────────────────────────────
  let notice: Notice | null = null;
  if (!hasPros) {
    notice = { text: t(!anyNorm ? "vsPro.notice.noData" : rank === "all" ? "vsPro.notice.noProsAll" : "vsPro.notice.noPros") };
  } else if (chosen && theirMatches === 0) {
    notice =
      map !== "all" && !chosen.maps.includes(map)
        ? {
            text: t("vsPro.notice.playerNoMap", { name: chosen.name, map: mapName }),
            href: hrefWith({ map: "all" }),
            action: t("vsPro.showAllMaps"),
          }
        : { text: t("vsPro.notice.playerNoSide", { name: chosen.name }) };
  } else if (tab === "normy" && mine.rows.length > 0 && mine.rows.length < MIN_VS_MATCHES) {
    notice = { text: t("vsPro.few", { n: mine.rows.length, min: MIN_VS_MATCHES }), href: "/upload", action: t("vsPro.upload") };
  } else if (tab === "normy" && chosen && playerTooFew(c)) {
    notice = { text: t("vsPro.fewPlayer", { n: theirMatches, min: MIN_VS_MATCHES, name: chosen.name }) };
  } else if (anyNorm && !onMap) {
    notice = { text: t("vsPro.notice.noMap", { who: vs === "rank" ? rankName : proName, map: mapName }) };
  }

  /** Nothing of the player's own here: one sentence and the way out instead of the comparison. */
  let nothing: Required<Notice> | null = null;
  if (!steamId) nothing = { text: t("vsPro.notice.noSteam"), href: "/settings", action: t("vsPro.connect") };
  else if (mine.rows.length === 0) {
    const filtered = (map !== "all" || side !== "all") && myMaps.length > 0;
    // Analysed matches without samples: a new version of the analysis is still being counted by the worker.
    const counting = !filtered && (await prisma.matchPlayer.count({ where: { steamId, match: { upload: { kind: "PLAYER", userId, deletedAt: null } } } })) > 0;
    if (counting) nothing = { text: t("vsPro.diffs.counting"), href: "/training", action: t("vsPro.toTraining") };
    else nothing = filtered
      ? { text: t("vsPro.diffs.noYou"), href: hrefWith({ map: "all", side: "all" }), action: t("vsPro.showAllMine") }
      : { text: t("vsPro.diffs.noMatches"), href: "/upload", action: t("vsPro.upload") };
  }

  const badge = small && <Badge variant="warning" className="whitespace-nowrap">{t("vsPro.smallSample")}</Badge>;

  return (
    <Studio>
      <StudioHeader
        title={t("vsPro.title")}
        center={
          tab !== "role" && score && (
            // On a phone as wide as the header's content (the frame minus its padding), so the number starts at the left edge.
            <div className="flex w-[calc(100cqw-1.5rem)] items-center sm:w-[calc(100cqw-2.5rem)] gap-2.5 @[45rem]/studio:w-auto @[45rem]/studio:gap-3" data-testid="vs-pro-score">
              <span className="font-mono text-[40px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[46px]">
                {score.ok}
                <span className="text-3xl font-normal text-[var(--text-tertiary)]">/{score.of}</span>
              </span>
              <span className="min-w-0 max-w-[9rem] text-[13px] leading-tight text-[var(--text-secondary)] sm:text-sm sm:leading-tight @[64rem]/studio:max-w-none @[64rem]/studio:whitespace-nowrap">
                {vs === "rank" && rank === "all" ? t("vsPro.score.labelAll") : t("vsPro.score.label", { who: vs === "pro" ? proName.toLowerCase() : themName })}
              </span>
              <InfoPopover label={t("vsPro.score.how")}>
                <p>{t("vsPro.score.info", { min: MIN_JUDGED_MATCHES })}</p>
              </InfoPopover>
            </div>
          )
        }
        meta={
          mine.rows.length > 0 && (
            <span className="flex flex-col items-end gap-x-1.5 whitespace-nowrap text-right sm:flex-row sm:items-center">
              <span>
                {t("vsPro.you")}: <MonoNumbers text={count("matches", mine.rows.length)} />
              </span>
              {(chosen || (anyNorm && poolResults > 0)) && (
                <>
                  <span className="max-sm:hidden" aria-hidden>·</span>
                  <span>
                    {themName}: <MonoNumbers text={chosen ? count("matches", theirMatches) : poolLabel} />
                  </span>
                </>
              )}
              {badge && <span className="max-sm:mt-1 sm:ml-1">{badge}</span>}
            </span>
          )
        }
      />

      <div className="flex flex-col border-b border-[var(--border)] @[56rem]/studio:flex-row @[56rem]/studio:items-center @[56rem]/studio:justify-between">
        <LinkTabs
          label={t("vsPro.title")}
          className="px-1 sm:px-3 @[56rem]/studio:border-b-0"
          items={TABS.map((k) => ({ href: hrefWith({ tab: k }), label: t(`vsPro.tab.${k || "diffs"}` as MessageKey), active: k === tab }))}
        />
        <Suspense>
          <PlayFilters
            map={map}
            maps={[{ value: "all", label: t("vsPro.allMaps") }, ...[...maps].sort().map((m) => ({ value: m, label: mapDisplayName(m) }))]}
            side={side}
            vs={vs}
            versus={tab !== "role"}
            proLabel={proName}
            rank={rank}
            ranks={["all", ...ranks].map((r) => ({ value: r, label: shortRank(t, r) }))}
            players={[...players]
              .sort((a, b) => Number(a.matches < MIN_VS_MATCHES) - Number(b.matches < MIN_VS_MATCHES) || Number(b === favorite) - Number(a === favorite))
              .map((p) => ({
                steamId: p.steamId,
                name: p.name,
                detail: [count("matches", p.matches), ...(p.roles[0] ? [t(roleKey(p.roles[0]))] : [])].join(" · "),
                few: p.matches < MIN_VS_MATCHES,
              }))}
            player={picked?.steamId ?? null}
            favorite={favorite?.steamId ?? null}
          />
        </Suspense>
      </div>

      {tab !== "" && nothing ? (
        <NoticeLine notice={nothing} button />
      ) : (
        notice && tab !== "role" && !(tab === "" && nothing) && <NoticeLine notice={notice} />
      )}

      {tab === "" && nothing && (
        <EmptyState
          icon={Swords}
          title={nothing.text}
          className="rounded-none border-0 bg-transparent shadow-none"
          action={
            <Link href={nothing.href} className={buttonVariants({ variant: "cta" })}>
              {nothing.action}
            </Link>
          }
        />
      )}

      {tab === "" && !nothing && (
        <VsProCompare
          c={c}
          compared={withoutVerdicts(compared, c.thin)}
          score={score}
          sampleLabel={sampleLabel}
          matchesLabel={(n) => count("matches", n)}
          resultsLabel={(n) => count("results", n)}
          allProsHref={hrefWith({ vs: "pro" })}
        />
      )}

      {tab === "normy" && (
        <VsProNormsTab c={c} poolLabel={`${count("demos", demos)}, ${count("results", players.reduce((n, p) => n + p.matches, 0))}`} />
      )}

      {tab === "role" && <VsProRoles rows={mine.rows} table={table} where={where} thin={c.thin} t={t} />}
    </Studio>
  );
}

/** One sentence above a tab; `button` when the way out is the point of it. */
function NoticeLine({ notice, button }: { notice: Notice; button?: boolean }) {
  return (
    <p role="note" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border)] px-3 py-2.5 text-[13px] text-[var(--text-secondary)] sm:px-5">
      {notice.text}
      {notice.href && (
        <Link href={notice.href} className={button ? buttonVariants({ variant: "cta", size: "sm" }) : "font-semibold text-[var(--accent-hover)] hover:underline"}>
          {notice.action}
        </Link>
      )}
    </p>
  );
}

/** "faceit:2" before "faceit:10", FACEIT before Premier before MM. */
function compareRanks(a: string, b: string): number {
  const order = (p: string) => (p.startsWith("faceit") ? 0 : p.startsWith("premier") ? 1 : 2);
  const value = (p: string) => Number(p.split(":")[1]) || 0;
  return order(a) - order(b) || value(a) - value(b);
}
