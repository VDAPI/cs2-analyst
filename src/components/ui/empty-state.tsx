import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Card } from "./card";
import { TitleInfo } from "./title-info";

interface EmptyStateProps {
  icon?: LucideIcon;
  /** The one sentence on the screen. */
  title: string;
  /** Why and what then: a string goes under the (i). */
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

/** "Nothing here yet" in one row: a sentence and the next step. No frame of its own inside a card. */
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <Card
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-3 in-data-card:border-0 in-data-card:p-0",
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && <Icon className="h-5 w-5 shrink-0 text-[var(--text-tertiary)]" aria-hidden />}
        <p className="min-w-0 text-sm font-medium text-[var(--text-primary)]">{title}</p>
        {typeof description === "string" && description && <TitleInfo title={title}>{description}</TitleInfo>}
      </div>
      {description && typeof description !== "string" && (
        <p className="text-[13px] text-[var(--text-tertiary)]">{description}</p>
      )}
      {action && <div className="flex flex-wrap items-center gap-2 sm:ml-auto">{action}</div>}
    </Card>
  );
}
