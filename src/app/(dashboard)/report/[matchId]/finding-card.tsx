"use client";

import { lazy, Suspense, useState } from "react";
import Link from "next/link";
import { Eye, Play, Sparkles, Target } from "lucide-react";
import { FindingTag, buttonVariants } from "@/components/ui";
import { LazyFindingClip } from "@/components/replay/finding-clip-lazy";
import type { RadarConfig } from "@/lib/canvas/radar";
import { fmtFindingValue, fmtRoundTime, replayHref, type FindingView } from "@/lib/findings/view";
import { useT } from "@/lib/i18n/client";
import { hasLineupPractice } from "@/lib/training/lineup-trainer";
import { cn } from "@/lib/utils/cn";
import { FindingImpact } from "@/components/winprob/finding-impact";
import { ShareButton } from "@/components/share/share-button";
import { findingClipShare } from "@/lib/clips/clip";
import { asRole, roleKey } from "@/lib/roles/view";

// Opened on demand, so its code loads on demand too (S28).
const ProAdvicePanel = lazy(() =>
  import("@/components/winprob/pro-advice").then((m) => ({ default: m.ProAdvicePanel }))
);

export interface ClipContext {
  matchId: string;
  mapName: string;
  mapConfig: RadarConfig | null;
  /** Public link token: clips load through the link (S16). */
  share?: string | null;
  /** Public view (share link or the /demo example, S21): no replay, pro or lineup buttons. */
  readOnly?: boolean;
}

/** One mistake: when, what, the numbers, the advice, a 2D clip on demand and a jump into the replay. */
export function FindingCard({
  finding: f,
  ctx,
  clip,
  targetName,
  showAdvice = true,
}: {
  finding: FindingView;
  ctx: ClipContext;
  clip: { before: number; after: number };
  targetName: string | null;
  showAdvice?: boolean;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [pro, setPro] = useState(false);
  const role = asRole(f.role);
  // The one place that decides about "Co zrobiłby pro?": it needs enough pro rounds like this one.
  const canAskPro = !ctx.readOnly && f.proReady;
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">R{f.roundNumber}</span>
        <span className="font-mono text-sm text-[var(--text-tertiary)]">{fmtRoundTime(f.roundTime)}</span>
        {role && (
          <span className="text-xs text-[var(--accent-2)]">{t("roles.findingRole", { role: t(roleKey(role)) })}</span>
        )}
        <FindingTag severity={f.severity} className="ml-auto" />
      </div>
      <p className="text-sm text-[var(--text-secondary)]">
        {f.detail}
        {targetName && <span className="text-[var(--text-tertiary)]"> · przeciwko {targetName}</span>}
      </p>
      {f.values.length > 0 && (
        <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-[var(--text-tertiary)]">
          {f.values.map((v) => (
            <span key={v.label}>
              {v.label}: <span className="font-mono text-[var(--text-primary)]">{fmtFindingValue(v)}</span>
            </span>
          ))}
        </p>
      )}
      {f.wp && <FindingImpact wp={f.wp} />}
      {showAdvice && (
        <p className="rounded-lg bg-[var(--accent-muted)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]">
          <span className="font-semibold text-[var(--accent-hover)]">Rada: </span>
          {f.advice}
        </p>
      )}
      {open && (
        <LazyFindingClip
          matchId={ctx.matchId}
          mapName={ctx.mapName}
          mapConfig={ctx.mapConfig}
          roundNumber={f.roundNumber}
          tick={f.tick}
          steamId={f.steamId}
          targetSteamId={f.targetSteamId}
          severity={f.severity}
          clip={clip}
          share={ctx.share}
          autoLoad
          label={`${f.label}, runda ${f.roundNumber}, ${fmtRoundTime(f.roundTime)}`}
          exportInfo={{
            title: f.label,
            subtitle: `${ctx.mapName} · R${f.roundNumber} · ${fmtRoundTime(f.roundTime)}`,
            map: ctx.mapName,
            round: f.roundNumber,
          }}
        />
      )}
      {pro && (
        <Suspense fallback={null}>
          <ProAdvicePanel matchId={ctx.matchId} findingId={f.id} mapName={ctx.mapName} mapConfig={ctx.mapConfig} />
        </Suspense>
      )}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "flex-1 sm:flex-none")}
        >
          <Eye className="h-3.5 w-3.5" aria-hidden />
          {open ? "Ukryj 2D" : "Podgląd 2D"}
        </button>
        {canAskPro && (
          <button
            type="button"
            onClick={() => setPro((o) => !o)}
            aria-expanded={pro}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "flex-1 sm:flex-none")}
          >
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-2)]" aria-hidden />
            {pro ? t("winprob.proHide") : t("winprob.proButton")}
          </button>
        )}
        {!ctx.readOnly && (
          <Link
            href={replayHref(ctx.matchId, f)}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "flex-1 sm:flex-none")}
          >
            <Play className="h-3.5 w-3.5" aria-hidden />
            W replayu
          </Link>
        )}
        {!ctx.readOnly && open && (
          <ShareButton
            variant="ghost"
            label={t("clips.shareClip")}
            hint={t("clips.shareHint")}
            request={{ kind: "clip", matchId: ctx.matchId, steamId: f.steamId, round: f.roundNumber, clip: findingClipShare(f, clip) }}
          />
        )}
        {!ctx.readOnly && hasLineupPractice(f.type) && (
          <Link
            href={`/lineups?finding=${encodeURIComponent(f.id)}`}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "flex-1 sm:flex-none")}
          >
            <Target className="h-3.5 w-3.5" aria-hidden />
            {t("lineups.practiceButton")}
          </Link>
        )}
      </div>
    </div>
  );
}
