import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import Link from "next/link";
import { Link2, Users } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { getT } from "@/lib/i18n/server";
import { InfoPopover } from "@/components/ui";
import { FriendAction, InviteLink } from "@/components/friends/friend-actions";
import { FriendsScreen, type PanelContent } from "@/components/friends/friends-screen";
import type { FriendItem } from "@/components/friends/friends-ranking";
import { Count, Fold, PersonRow } from "@/components/friends/person-row";
import { ChallengesSummary, WeeklyChallenges, type ChallengeView } from "@/components/friends/weekly-challenges";
import { ensureFriendCode, friendPath, friendSuggestions, listFriends, loadRankingInputs, type FriendSuggestion } from "@/lib/friends/load";
import { MIN_RANKING_MATCHES, RANKING_METRICS, RANKING_WINDOW, buildBoard, isRankingMetric, needsTries } from "@/lib/friends/ranking";
import { challengeDaysLeft, challengeWeek, challengesForWeek, evaluateChallenge, weekReadFrom } from "@/lib/friends/challenges";
import { MIN_METRIC_SAMPLES } from "@/lib/findings/report";
import { progressMetric } from "@/lib/progress/metrics";
import { formatDate } from "@/lib/utils/formatters";
import { pluralForm, type MessageKey, type TFunction } from "@/lib/i18n/translate";

interface Props {
  searchParams: Promise<{ metric?: string }>;
}

/** Suggestions shown before "More". */
const TOP_SUGGESTIONS = 3;

const SOURCE_KEY: Record<string, MessageKey> = {
  invite: "friends.sourceInvite",
  faceit: "friends.sourceFaceit",
  match: "friends.sourceMatch",
};

/** An account may have no name; the reader's language has a word for it. */
const named = <P extends { name: string | null }>(p: P, t: TFunction) => ({ ...p, name: p.name ?? t("friends.someone") });

/** People the player may know; streamed in, because it may wait for FACEIT. */
async function Suggestions({ userId }: { userId: string }) {
  const { t } = await getT();
  const list = await friendSuggestions(prisma, userId);
  if (list.length === 0) return null;
  const row = (s: FriendSuggestion) => (
    <PersonRow key={s.userId} person={named(s, t)} note={t(SOURCE_KEY[s.source])}>
      <FriendAction kind="request" userId={s.userId} name={named(s, t).name} />
    </PersonRow>
  );
  return (
    <>
      <ul className="border-t border-[var(--divider)]" aria-label={t("friends.suggestions")}>
        {list.slice(0, TOP_SUGGESTIONS).map(row)}
      </ul>
      {list.length > TOP_SUGGESTIONS && (
        <Fold
          label={
            <>
              {t("friends.more")} <Count>{list.length - TOP_SUGGESTIONS}</Count>
            </>
          }
        >
          {list.slice(TOP_SUGGESTIONS).map(row)}
        </Fold>
      )}
    </>
  );
}

/**
 * Friends (S25): the player's place among friends in any metric, requests,
 * this week's challenges, suggestions (FACEIT friends, players of the
 * player's matches) and the invite link.
 */
export default async function FriendsPage({ searchParams }: Props) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect("/login");
  const userId = session.user.id;
  const query = await searchParams;
  const { t, locale } = await getT();
  const now = new Date();
  const week = challengeWeek(now);

  const [me, code, lists] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true, faceitNickname: true, image: true } }),
    ensureFriendCode(prisma, userId),
    listFriends(prisma, userId),
  ]);
  const [friends, incoming, outgoing] = [lists.friends, lists.incoming, lists.outgoing].map((list) => list.map((p) => named(p, t)));
  const alone = friends.length === 0;
  const myName = me?.name?.trim() || me?.faceitNickname || t("friends.me");
  const inputs = await loadRankingInputs(prisma, { id: userId, name: myName }, friends, { latest: RANKING_WINDOW, since: weekReadFrom(week) });
  const images: Record<string, string | null> = { [userId]: me?.image ?? null };
  for (const f of friends) images[f.userId] = f.image;
  const board = buildBoard(inputs);
  const metric = isRankingMetric(query.metric) ? query.metric : RANKING_METRICS[0];

  const challenges: ChallengeView[] = challengesForWeek(week).map((def) => {
    const people = inputs.map((p) => ({ p, progress: evaluateChallenge(def, p.matches, week) }));
    return {
      def,
      mine: people.find((x) => x.p.isMe)!.progress,
      finishers: people
        .filter((x) => !x.p.isMe && x.progress.completed)
        .map(({ p }) => ({ userId: p.userId, name: p.name, image: images[p.userId] ?? null })),
    };
  });
  const withTries = challenges.filter((c) => needsTries(progressMetric(c.def.metric)!)).map((c) => t(`progressMetrics.${c.def.metric}` as MessageKey));
  const daysLeft = challengeDaysLeft(now);
  const challengesPanel: PanelContent = {
    title: t("friends.challenges"),
    summary: <ChallengesSummary challenges={challenges} />,
    actions: (
      // The key: streamed from the server it reaches the panel as one of several children, and React warns without it.
      <span key="actions" className="ml-auto flex items-center gap-2 text-xs text-[var(--text-tertiary)]">
        {daysLeft === 1 ? t("friends.lastDay") : t("friends.daysLeft", { n: daysLeft })}
        <InfoPopover label={t("friends.challengeRules")}>
          <p>{t("friends.challengesHint")}</p>
          {withTries.length > 0 && <p>{t("friends.challengesTries", { tries: MIN_METRIC_SAMPLES, metrics: withTries.join(", ") })}</p>}
        </InfoPopover>
      </span>
    ),
    content: <WeeklyChallenges challenges={challenges} />,
  };

  const link = <InviteLink path={friendPath(code)} />;
  const more = (
    <>
      <Suspense fallback={null}>
        <Suggestions userId={userId} />
      </Suspense>
      {outgoing.length > 0 && (
        <Fold
          label={
            <>
              {t("friends.outgoing")} <Count>{outgoing.length}</Count>
            </>
          }
        >
          {outgoing.map((f) => (
            <PersonRow key={f.id} person={f} note={t("friends.waiting")}>
              <FriendAction kind="cancel" id={f.id} name={f.name} />
            </PersonRow>
          ))}
        </Fold>
      )}
    </>
  );
  const invitePanel: PanelContent = {
    title: t("friends.invite"),
    summary: (
      <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
        <Users className="h-4 w-4" aria-hidden />
        {friends.length}
      </span>
    ),
    content: (
      <>
        <div className="px-3 pb-1.5 pt-3 sm:px-5 sm:pt-4">{link}</div>
        {more}
      </>
    ),
  };

  // Ranked for the viewer only: without a linked account friends see no numbers.
  const mine = inputs.find((p) => p.isMe)!;
  const hidden = !alone && !mine.linked && mine.matches.length >= MIN_RANKING_MATCHES;
  const notices = (
    <>
      {incoming.length > 0 && (
        <ul aria-label={t("friends.incoming")} className="border-b border-[var(--border)] shadow-[inset_3px_0_0_var(--accent)]">
          {incoming.map((f) => (
            <PersonRow key={f.id} person={f} note={t("friends.invitesYou")}>
              <FriendAction kind="accept" id={f.id} name={f.name} />
              <FriendAction kind="decline" id={f.id} name={f.name} />
            </PersonRow>
          ))}
        </ul>
      )}
      {hidden && (
        <p className="flex items-center gap-x-3 border-b border-[var(--border)] px-3 text-sm text-[var(--text-secondary)] shadow-[inset_3px_0_0_var(--warning)] sm:px-5">
          <Link2 className="h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden />
          <span className="min-w-0 flex-1 py-2 leading-tight">{t("friends.linkHint")}</span>
          <Link href="/settings" className="inline-flex min-h-11 shrink-0 items-center font-semibold text-[var(--accent)] hover:text-[var(--accent-hover)]">
            {t("friends.linkSteam")}
          </Link>
        </p>
      )}
    </>
  );

  const matchesOf = new Map(board[0].rows.map((r) => [r.userId, r.matches]));
  const items: FriendItem[] = friends.map((f) => {
    const n = matchesOf.get(f.userId) ?? 0;
    return {
      id: f.id,
      userId: f.userId,
      name: f.name,
      note: [
        t("friends.since", { date: formatDate(f.since) }),
        t(SOURCE_KEY[f.source] ?? "friends.sourceInvite"),
        t(`friends.matches.${pluralForm(locale, n)}`, { n }),
      ].join(" · "),
    };
  });

  return (
    <FriendsScreen
      board={board}
      initialMetric={metric}
      friends={items}
      images={images}
      rules={{ window: RANKING_WINDOW, minMatches: MIN_RANKING_MATCHES }}
      notices={notices}
      challenges={challengesPanel}
      invite={alone ? null : invitePanel}
      start={alone ? link : undefined}
      below={alone ? more : undefined}
    />
  );
}
