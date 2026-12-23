import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { TitleInfo } from "./title-info";

interface PageHeaderProps {
  title: React.ReactNode;
  /** A string goes under the (i); other content (score, date, links) stays visible beside the title. */
  description?: React.ReactNode;
  /** Context after the title (the team's name). A plain string shows only below a menu screen (with `back`): on the others the menu already says it. A public page has no menu: pass a node there (`<>…</>`). */
  eyebrow?: React.ReactNode;
  /** Buttons on the right; wraps under the title on phones. */
  actions?: React.ReactNode;
  back?: { href: string; label: string };
  className?: string;
}

/** The one compact row every app screen starts with; titles look like `StudioHeader`. */
export function PageHeader({ title, description, eyebrow, actions, back, className }: PageHeaderProps) {
  const hint = typeof description === "string" ? description : null;
  return (
    <header
      className={cn(
        "flex min-h-12 flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border)] pb-3",
        className
      )}
    >
      <div className="flex min-w-0 max-w-full items-center gap-x-1">
        {back && (
          <Link
            href={back.href}
            aria-label={back.label}
            title={back.label}
            className="-ml-2 grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </Link>
        )}
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="min-w-0 break-words font-display text-xl font-bold uppercase leading-tight tracking-[0.04em] text-[var(--text-primary)] sm:text-[26px]">
              {title}
            </h1>
            {hint && <TitleInfo>{hint}</TitleInfo>}
          </div>
          {eyebrow && (back || typeof eyebrow !== "string") && <p className="text-[13px] text-[var(--text-tertiary)]">{eyebrow}</p>}
        </div>
      </div>
      {description && hint === null && (
        <p className="min-w-0 grow basis-full text-[13px] text-[var(--text-secondary)] max-md:order-1 md:basis-64">{description}</p>
      )}
      {actions && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{actions}</div>}
    </header>
  );
}
