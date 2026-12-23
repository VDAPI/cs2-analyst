import { cn } from "@/lib/utils/cn";

/** h2 for a block of content inside a screen. */
export function SectionTitle({
  children,
  action,
  className,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2", className)}>
      <h2 className="font-display text-base font-semibold uppercase tracking-[0.06em] text-[var(--text-primary)]">{children}</h2>
      {action}
    </div>
  );
}
