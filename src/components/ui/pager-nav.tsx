"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { useT } from "@/lib/i18n/client";

interface PagerNavProps {
  page: number;
  links: { page: number; href: string }[];
  prev?: string;
  next?: string;
}

const item =
  "flex min-h-9 min-w-9 items-center justify-center rounded-md border px-2 font-mono text-sm tabular-nums transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11";
const idle = "border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)]";

/** The links of a `Pager`. */
export function PagerNav({ page, links, prev, next }: PagerNavProps) {
  const t = useT();
  return (
    <nav aria-label={t("common.pages")} className="flex flex-wrap items-center justify-center gap-1.5">
      {prev && (
        <Link href={prev} className={cn(item, idle)} aria-label={t("common.prevPage")}>
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </Link>
      )}
      {links.map((link, i) => (
        <span key={link.page} className="flex items-center gap-1.5">
          {i > 0 && link.page - links[i - 1].page > 1 && <span className="text-[var(--text-tertiary)]">…</span>}
          <Link
            href={link.href}
            aria-current={link.page === page ? "page" : undefined}
            className={cn(item, link.page === page ? "border-[var(--border-active)] bg-[var(--accent-muted)] text-[var(--text-primary)]" : idle)}
          >
            {link.page}
          </Link>
        </span>
      ))}
      {next && (
        <Link href={next} className={cn(item, idle)} aria-label={t("common.nextPage")}>
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
      )}
    </nav>
  );
}
