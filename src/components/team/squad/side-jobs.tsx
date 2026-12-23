"use client";

import { SIDE_VAR } from "@/components/studio/tones";
import { useT } from "@/lib/i18n/client";
import type { Job, SideJobs } from "@/lib/team/squad";

/** The one thing the table adds up to: how the five split the jobs on each side, and which job nobody has. */
export function SideJobsLine({ jobs }: { jobs: SideJobs[] }) {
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
              <b key={job} className="font-semibold text-[var(--warning)]">
                {t(`teamSquad.noJob.${job as Extract<Job, "A" | "B" | "entry" | "awp">}`)}
              </b>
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
