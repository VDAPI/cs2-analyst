"use client";

import { useState } from "react";
import Link from "next/link";
import { UserAvatar, buttonVariants } from "@/components/ui";
import { FriendAction } from "@/components/friends/friend-actions";
import { Count, Fold, PersonRow } from "@/components/friends/person-row";
import { useT } from "@/lib/i18n/client";
import { formatProgressValue } from "@/lib/progress/format";
import type { BoardMetric } from "@/lib/friends/ranking";
import { cn } from "@/lib/utils/cn";

/** Rows shown before "Show all" (the player's own row always stays). */
const TOP_ROWS = 10;

type Row = BoardMetric["rows"][number];
type Images = Record<string, string | null>;
type Rules = { window: number; minMatches: number };

/** One accepted friend: the Friendship row and a line about them. */
export interface FriendItem {
  id: string;
  userId: string;
  name: string;
  note: string;
}

// Shared by the rows and the line above them, so "better" sits over the axis.
const ROW = "flex items-center gap-2 px-3 sm:gap-3 sm:px-5";
const NAME = "w-[136px] shrink-0 sm:w-40";
const VALUE = "w-14 shrink-0 text-right md:w-[72px]";
// Beside the value; phones put it under the value and leave the width to the axis.
const SAMPLE = "w-9 shrink-0 text-right max-sm:hidden";

/** Everybody: ranked players on one axis (better = further right), then those without a place and why; the player's own row is always there. */
export function FriendsRanking({ metric, contest, images, rules }: { metric: BoardMetric; contest: boolean; images: Images; rules: Rules }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const { rows } = metric;
  const me = rows.find((r) => r.isMe);
  const shown = all ? rows : rows.filter((r, i) => i < TOP_ROWS || r.isMe);

  return (
    <>
      {rows.some((r) => r.pos != null) && (
        <div className={cn(ROW, "h-7 border-b border-[var(--divider)] text-xs text-[var(--text-secondary)]")} aria-hidden>
          <span className="w-5 shrink-0" />
          <span className="w-8 shrink-0 max-sm:hidden" />
          <span className={NAME} />
          <span className="min-w-0 flex-1 whitespace-nowrap text-right">{t("friends.better")} →</span>
          <span className={SAMPLE} />
          <span className={VALUE} />
        </div>
      )}
      <ol>
        {shown.map((r) => (
          <RankingRowItem key={r.userId} row={r} metric={metric} contest={contest} mine={me?.pos ?? null} image={images[r.userId] ?? null} rules={rules} />
        ))}
      </ol>
      {rows.length > shown.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="min-h-11 w-full border-t border-[var(--divider)] text-sm font-semibold text-[var(--text-tertiary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)]"
        >
          {t("friends.showAll")} <span className="font-mono">{rows.length}</span>
        </button>
      )}
    </>
  );
}

/** "Znajomi 7": since when, from where, and the way to remove one. */
export function FriendsList({ friends, images }: { friends: FriendItem[]; images: Images }) {
  const t = useT();
  return (
    <Fold
      label={
        <>
          {t("friends.title")} <Count>{friends.length}</Count>
        </>
      }
    >
      {friends.map((f) => (
        <PersonRow key={f.id} person={{ name: f.name, image: images[f.userId] ?? null }} note={f.note}>
          <FriendAction kind="remove" id={f.id} name={f.name} />
        </PersonRow>
      ))}
    </Fold>
  );
}

function MatchesSoFar({ n, of }: { n: number; of: number }) {
  const t = useT();
  return (
    <span className="whitespace-nowrap">
      <span className="font-mono">
        {n}/{of}
      </span>{" "}
      {t("friends.matchesWord")}
    </span>
  );
}

/** What gets the player a place: "1/3 meczów" and a match to add, or an account to link. */
function MyNextStep({ row, minMatches }: { row: Row; minMatches: number }) {
  const t = useT();
  const unlinked = row.state === "unlinked";
  return (
    <span className="flex shrink-0 items-center gap-3 text-sm text-[var(--text-secondary)]">
      {(!unlinked || row.matches > 0) && <MatchesSoFar n={row.matches} of={minMatches} />}
      <Link href={unlinked ? "/settings" : "/upload"} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "border-[var(--accent)] text-[var(--text-primary)]")}>
        {unlinked ? t("friends.linkSteam") : t("friends.addMatch")}
      </Link>
    </span>
  );
}

function RankingRowItem({ row: r, metric, contest, mine, image, rules }: { row: Row; metric: BoardMetric; contest: boolean; mine: number | null; image: string | null; rules: Rules }) {
  const t = useT();
  const first = contest && r.rank === 1;
  const sample = r.matches < rules.window && (
    <>
      {r.matches}/{rules.window}
      <span className="sr-only"> {t("friends.matchesWord")}</span>
    </>
  );
  const from = mine != null && r.pos != null ? Math.min(mine, r.pos) : 0;
  const width = mine != null && r.pos != null ? Math.abs(r.pos - mine) : 0;
  const slide = "transition-[left,width] duration-300 ease-out motion-reduce:transition-none";

  return (
    <li
      aria-current={r.isMe ? "true" : undefined}
      className={cn(ROW, "h-12 border-t border-[var(--divider)] first:border-t-0 md:h-14", r.isMe && "bg-[var(--accent-muted)] shadow-[inset_3px_0_0_var(--accent)]")}
    >
      <span className={cn("w-5 shrink-0 text-center font-mono text-sm font-bold", first ? "text-[var(--accent-2)]" : "text-[var(--text-tertiary)]")}>{(contest ? r.rank : null) ?? "–"}</span>
      {/* Phones give the avatar's place to the axis. */}
      <UserAvatar name={r.name} image={image} size="sm" className="max-sm:hidden" />
      <span title={r.name} className={cn("truncate text-sm font-semibold text-[var(--text-primary)] md:text-[15px]", r.pos != null ? NAME : "min-w-0 flex-1")}>
        {r.isMe ? t("friends.me") : r.name}
      </span>
      {r.pos != null && (
        <span className="relative min-w-0 flex-1 self-stretch" aria-hidden>
          {mine != null && (
            <>
              <span className={cn("absolute inset-y-0 border-l border-dashed border-[var(--accent)]", slide)} style={{ left: `${mine}%` }} />
              <span
                className={cn("absolute top-1/2 h-1 -translate-y-1/2 rounded-full", slide, first ? "bg-[var(--accent-2)] opacity-60" : "bg-[var(--text-tertiary)] opacity-60")}
                style={{ left: `${from}%`, width: `${width}%` }}
              />
            </>
          )}
          <span
            className={cn(
              "absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full",
              slide,
              r.isMe
                ? "bg-[var(--accent)] shadow-[0_0_0_5px_var(--accent-muted)]"
                : cn("shadow-[0_0_0_3px_var(--surface-1)]", first ? "bg-[var(--accent-2)]" : "bg-[var(--text-secondary)]")
            )}
            style={{ left: `${r.pos}%` }}
          />
        </span>
      )}
      {r.value != null ? (
        <>
          <span className={cn(SAMPLE, "font-mono text-xs tabular-nums text-[var(--text-tertiary)]")}>{sample}</span>
          <span className={cn(VALUE, "whitespace-nowrap font-mono [word-spacing:-0.35em] text-[15px] font-bold tabular-nums md:text-base", first ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
            {formatProgressValue(metric, r.value)}
            {sample && <span className="block text-xs font-normal leading-none text-[var(--text-tertiary)] sm:hidden">{sample}</span>}
          </span>
        </>
      ) : r.state === "samples" ? (
        <span className="shrink-0 text-[13px] text-[var(--text-secondary)]">{t("friends.tooFewTries")}</span>
      ) : r.isMe ? (
        <MyNextStep row={r} minMatches={rules.minMatches} />
      ) : (
        <span className="shrink-0 text-[13px] text-[var(--text-secondary)]">
          {r.state === "matches" ? <MatchesSoFar n={r.matches} of={rules.minMatches} /> : t("friends.unlinked")}
        </span>
      )}
    </li>
  );
}
