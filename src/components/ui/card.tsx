import { cn } from "@/lib/utils/cn";
import { TitleInfo } from "./title-info";

/** Flat surface with a hairline. Reacts to the pointer only when it is inside a link. */
export function Card({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-card=""
      className={cn(
        "min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-4 transition-colors duration-150 in-[a:hover]:border-[var(--border-hover)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  /** A string goes under the (i); other content (numbers, links) stays visible. */
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2", className)}>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1.5">
          <h3 className="min-w-0 font-display text-sm font-semibold uppercase tracking-[0.08em] text-[var(--text-primary)]">{title}</h3>
          {typeof description === "string" && description && <TitleInfo title={title}>{description}</TitleInfo>}
        </div>
        {description && typeof description !== "string" && (
          <p className="mt-0.5 text-[13px] text-[var(--text-tertiary)]">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}
