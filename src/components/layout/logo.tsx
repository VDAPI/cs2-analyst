import Link from "next/link";
import { Crosshair } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export function Logo({
  compact,
  className,
  onClick,
  href = "/matches",
}: {
  compact?: boolean;
  className?: string;
  onClick?: () => void;
  href?: string;
}) {
  return (
    <Link href={href} onClick={onClick} aria-label="CS2 Analyst" className={cn("flex min-h-11 min-w-0 items-center gap-2.5 rounded-md focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none", className)}>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)]">
        <Crosshair className="h-4 w-4 text-[var(--on-accent)]" strokeWidth={2.5} />
      </span>
      {!compact && (
        <span className="truncate font-display text-base font-bold tracking-wide text-[var(--text-primary)]">
          CS2 <span className="text-[var(--text-secondary)]">Analyst</span>
        </span>
      )}
    </Link>
  );
}
