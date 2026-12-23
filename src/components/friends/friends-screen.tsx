"use client";

import { useState } from "react";
import { flushSync } from "react-dom";
import { UserPlus } from "lucide-react";
import { Button, InfoPopover } from "@/components/ui";
import { Panel, Studio, StudioColumns, StudioHeader, usePanel } from "@/components/studio";
import { FriendsPodium } from "@/components/friends/friends-podium";
import { FriendsList, FriendsRanking, type FriendItem } from "@/components/friends/friends-ranking";
import { ToolSelect } from "@/components/tools/segmented";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/translate";
import { formatDelta, formatProgressValue } from "@/lib/progress/format";
import type { BoardMetric } from "@/lib/friends/ranking";
import { cn } from "@/lib/utils/cn";

const RANKING = "znajomi.ranking";
const CHALLENGES = "znajomi.wyzwania";
const INVITE = "znajomi.zaproszenie";

export interface PanelContent {
  title: string;
  /** Result of a shut panel. */
  summary?: React.ReactNode;
  actions?: React.ReactNode;
  content: React.ReactNode;
}

interface Props {
  board: BoardMetric[];
  initialMetric: string;
  friends: FriendItem[];
  images: Record<string, string | null>;
  rules: { window: number; minMatches: number };
  /** Lines above the columns: requests waiting for an answer, an account to link. */
  notices?: React.ReactNode;
  challenges: PanelContent;
  /** The invite link and suggestions; null while the player has no friends (then `start`). */
  invite: PanelContent | null;
  /** The invite link under the podium: set while the player has no friends yet. */
  start?: React.ReactNode;
  /** Under the podium of a player without friends: suggestions, sent requests. */
  below?: React.ReactNode;
}

/**
 * Friends (S25): every metric arrives ranked from the server, so switching is
 * instant and also changes the place in the header; `?metric=` follows without
 * a request.
 */
export function FriendsScreen({ board, initialMetric, friends, images, rules, notices, challenges, invite, start, below }: Props) {
  const t = useT();
  const [key, setKey] = useState(initialMetric);
  const metric = board.find((m) => m.key === key) ?? board[0];
  const { place, rows } = metric;
  const ranked = rows.filter((r) => r.rank != null);
  const best = ranked[0];
  /** One result is no ranking: nobody is first and there is no place to show. */
  const contest = ranked.length > 1;
  const labelOf = (k: string) => t(`progressMetrics.${k}` as MessageKey);
  const label = labelOf(metric.key);

  // The ranking needs the wider column; a shut column still becomes a strip.
  const left = usePanel(RANKING).open;
  const challengesOpen = usePanel(CHALLENGES).open;
  const invitePanel = usePanel(INVITE);
  const bothOpen = left && (challengesOpen || (invitePanel.open && !!invite));

  function pick(next: string) {
    setKey(next);
    const url = new URL(window.location.href);
    if (next === board[0].key) url.searchParams.delete("metric");
    else url.searchParams.set("metric", next);
    window.history.replaceState(null, "", url);
  }

  /** Opens the invite panel, brings it into view and selects the link. */
  function goToInvite() {
    flushSync(invitePanel.show);
    const link = document.querySelector<HTMLInputElement>("[data-invite-link]");
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    link?.closest("section")?.scrollIntoView({ block: "nearest", behavior: calm ? "auto" : "smooth" });
    link?.focus({ preventScroll: true });
  }

  // The distance between two percentages is in percentage points.
  const step = metric.unit === "%" ? { ...metric, unit: "pp" } : metric;
  const gap = place?.gap && (
    <p className="whitespace-nowrap">
      <span className="whitespace-nowrap font-mono text-base font-semibold tabular-nums [word-spacing:-0.35em] text-[var(--text-primary)]">
        {place.gap.kind === "lead" ? formatProgressValue(step, place.gap.delta) : formatDelta(step, place.gap.delta)}
      </span>{" "}
      {place.gap.kind === "lead" ? t("friends.gapLead") : t("friends.gapTo", { place: place.gap.to })}
    </p>
  );

  return (
    <Studio>
      <StudioHeader
        title={t("friends.title")}
        center={
          contest && (
            <div className="flex flex-col items-center gap-1 pb-1 @[45rem]/studio:pb-0">
              <p role="img" aria-label={`${t("friends.yourPlace")} ${place?.rank ?? "–"} / ${ranked.length}, ${label}`} className="flex max-w-full items-baseline gap-2.5">
                <span className="flex shrink-0 items-baseline gap-2.5 font-mono text-[40px] font-semibold leading-none tracking-[-0.04em] tabular-nums sm:text-[46px]">
                  <span className={place?.rank === 1 ? "text-[var(--accent-2)]" : place ? "text-[var(--text-primary)]" : "text-[var(--text-disabled)]"}>{place?.rank ?? "–"}</span>
                  <span className="text-2xl font-normal text-[var(--text-tertiary)]">/ {ranked.length}</span>
                </span>
                <span className="min-w-0 text-sm font-semibold text-[var(--text-secondary)] sm:text-base">· {label}</span>
              </p>
              {gap && <div className="text-[13px] text-[var(--text-secondary)] @[45rem]/studio:hidden">{gap}</div>}
            </div>
          )
        }
        meta={
          !start && (
            <>
              {gap && <div className="hidden @[45rem]/studio:block">{gap}</div>}
              {/* Next to the ranking the invite panel is in sight already. */}
              <Button type="button" variant="ghost" size="icon" onClick={goToInvite} aria-label={t("friends.inviteJump")} title={t("friends.inviteJump")} className="@[60rem]/studio:hidden">
                <UserPlus className="h-5 w-5" aria-hidden />
              </Button>
            </>
          )
        }
      />
      {notices}
      <StudioColumns
        className={cn(bothOpen && "@[60rem]/studio:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]")}
        left={{
          panels: [RANKING],
          content: (
            <Panel
              id={RANKING}
              title={t("friends.ranking")}
              summary={
                best && (
                  <>
                    <span className="truncate font-sans font-normal text-[var(--text-secondary)]">{best.isMe ? t("friends.me") : best.name}</span>
                    <span className={contest ? "text-[var(--accent-2)]" : undefined}>{formatProgressValue(metric, best.value)}</span>
                  </>
                )
              }
              stripSummary={place ? `${place.rank}/${place.of}` : "–"}
              actions={
                <>
                  {!start && <MetricPicker options={board.map((m) => ({ key: m.key, label: labelOf(m.key) }))} value={metric.key} onPick={pick} />}
                  <InfoPopover label={t("friends.rules")} className={start ? "ml-auto" : undefined}>
                    <p>{t("friends.rulesWindow", { n: rules.window })}</p>
                    <p>
                      {metric.tries
                        ? t("friends.rulesPlaceTries", { matches: rules.minMatches, tries: metric.tries })
                        : t("friends.needMatches", { n: rules.minMatches })}
                    </p>
                  </InfoPopover>
                </>
              }
            >
              {start ? (
                <FriendsPodium metric={metric} label={label} images={images} start={start} />
              ) : (
                <FriendsRanking metric={metric} contest={contest} images={images} rules={rules} />
              )}
              {friends.length > 0 && <FriendsList friends={friends} images={images} />}
              {below}
            </Panel>
          ),
        }}
        right={{
          panels: invite ? [CHALLENGES, INVITE] : [CHALLENGES],
          content: (
            <>
              <Panel id={CHALLENGES} title={challenges.title} summary={challenges.summary} actions={challenges.actions} className="grow-0">
                {challenges.content}
              </Panel>
              {invite && (
                <Panel id={INVITE} title={invite.title} summary={invite.summary} actions={invite.actions}>
                  {invite.content}
                </Panel>
              )}
            </>
          ),
        }}
      />
    </Studio>
  );
}

/** The ranking's metric, in the panel's header: it changes the ranking and nothing else. */
function MetricPicker({ options, value, onPick }: { options: Array<{ key: string; label: string }>; value: string; onPick: (key: string) => void }) {
  const t = useT();
  return (
    <ToolSelect
      aria-label={t("friends.metricPicker")}
      value={value}
      onChange={(e) => onPick(e.target.value)}
      className="ml-auto flex-1 text-ellipsis font-semibold sm:w-60 sm:flex-none"
    >
      {options.map((o) => (
        <option key={o.key} value={o.key}>
          {o.label}
        </option>
      ))}
    </ToolSelect>
  );
}
