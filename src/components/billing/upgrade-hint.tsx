import Link from "next/link";
import { ArrowUpRight, Lock } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

interface Props {
  /** One short line: what the free team has, e.g. "3 ostatnie mecze". */
  text: string;
  /** Link label, e.g. "Plan Drużyna". */
  action: string;
  className?: string;
}

/** Shown where a free team's list ends (limits: src/lib/billing/team-access.ts). Works in server and client components. */
export function UpgradeHint({ text, action, className }: Props) {
  return (
    <div
      data-testid="upgrade-hint"
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[var(--border-active)] bg-[var(--accent-muted)] px-4 py-3",
        className
      )}
    >
      <p className="flex min-w-0 items-center gap-2 text-sm text-[var(--text-secondary)]">
        <Lock className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden />
        <span className="min-w-0">{text}</span>
      </p>
      <Link href="/pricing" className={buttonVariants({ variant: "primary", size: "sm" })}>
        {action}
        <ArrowUpRight className="h-4 w-4" aria-hidden />
      </Link>
    </div>
  );
}
