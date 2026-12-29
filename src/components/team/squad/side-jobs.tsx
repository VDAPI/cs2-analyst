"use client";

import Link from "next/link";
import { ListVideo, Play } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils/cn";
import { SIDE_VAR } from "@/components/studio/tones";
import { useT } from "@/lib/i18n/client";
import { playlistHref, type PlaylistEntry } from "@/lib/replay/playlist";
import { shareText, type JobGap, type JobGaps, type NeededJob, type SideJobs, type SquadFact } from "@/lib/team/squad";

/** The one thing the table adds up to: how the five split the jobs on each side, and which job nobody has. */
export function SideJobsLine({ jobs, gaps }: { jobs: SideJobs[]; gaps: JobGaps }) {
  const t = useT();
  return (
    <dl aria-label={t("teamSquad.jobs")} className="grid gap-x-10 gap-y-2 border-b border-[var(--border)] px-3 py-3 sm:px-5 @[56rem]/studio:grid-cols-2">
      {jobs.map(({ side, have, missing }) => (
        <div key={side} className="flex items-baseline gap-3">
          <dt className="w-6 shrink-0 font-mono text-base font-semibold" style={{ color: SIDE_VAR[side] }}>
            {side}
          </dt>
          <dd className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[15px]">
            {missing.map((job) => (
              <span key={job} className="inline-flex flex-wrap items-baseline gap-x-2">
                <b className="font-semibold text-[var(--warning)]">{t(`teamSquad.noJob.${job}`)}</b>
                {gaps[side][job] && <Gap job={job} gap={gaps[side][job]} />}
              </span>
            ))}
            {have.map(({ job, n }) => (
              <span key={job} className={job === "support" ? "text-[var(--text-tertiary)]" : undefined}>
                <b className="font-mono font-semibold tabular-nums">{n}</b> {t(`teamSquad.job.${job}`)}
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** What the missing job costs, and the rounds it went wrong in. */
function Gap({ job, gap: { won, of, moments } }: { job: NeededJob; gap: JobGap }) {
  const t = useT();
  const text = (
    <>
      {t(`teamSquad.gap.${job}`)}{" "}
      {/* Frags of two teams are a score, not a share. */}
      <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">{job === "awp" ? `${won}:${of - won}` : `${won}/${of}`}</span>
    </>
  );
  if (moments.length === 0) return <span className="text-[13px] text-[var(--text-secondary)]">{text}</span>;
  return (
    <Link
      href={playlistHref(moments, 0, true)}
      aria-label={t("teamSquad.gapWatch", { name: t(`teamSquad.gap.${job}`) })}
      className="inline-flex items-center gap-1.5 rounded text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:-my-3 pointer-coarse:min-h-11"
    >
      <span>{text}</span>
      <Play aria-hidden className="h-3 w-3 fill-current text-[var(--accent)]" />
    </Link>
  );
}

/** The player who surely stands out below the other four, with the moments to watch together. */
export function FactLine({ fact: { key, us, rest }, name, moments }: { fact: SquadFact; name: string; moments: PlaylistEntry[] }) {
  const t = useT();
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-3 py-2 text-[15px] sm:px-5">
      <b className="font-semibold">{name}</b>
      <span>
        <b className="font-mono font-semibold tabular-nums text-[var(--warning)]">
          {shareText(us.won, us.of)}
        </b>{" "}
        <span className="font-mono text-[13px] tabular-nums text-[var(--text-tertiary)]">
          ({us.won}/{us.of})
        </span>{" "}
        {t(`teamSquad.fact.${key}`)}
      </span>
      <span className="text-[13px] text-[var(--text-tertiary)]">
        {t("teamSquad.factRest")} <span className="font-mono tabular-nums">{`${shareText(rest.won, rest.of)} (${rest.won}/${rest.of})`}</span>
      </span>
      {moments.length > 0 && (
        <Link href={playlistHref(moments, 0, true)} className={cn(buttonVariants({ variant: "ghost" }), "h-8 gap-2 px-2 text-[var(--accent-hover)] sm:ml-auto pointer-coarse:h-11")}>
          <ListVideo className="h-4 w-4" aria-hidden />
          {t("teamSquad.watch")} <span className="font-mono tabular-nums">{moments.length}</span>
        </Link>
      )}
    </p>
  );
}
