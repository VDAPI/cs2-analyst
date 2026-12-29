"use client";

import { createContext, useContext } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import type { Cause } from "@/lib/findings/causes";
import { cn } from "@/lib/utils/cn";

/** Opens the clip window on the first of these situations; set by the report's board. */
export const SituationWatch = createContext<((keys: string[], cause: Cause | null) => void) | null>(null);

/**
 * From a number to the moments behind it. On the report it opens the clip
 * window over the page, elsewhere it is a link to that window.
 */
export function MomentsLink({ keys, cause, href, label, className }: { keys: string[]; cause: Cause | null; href: string | null; label: string; className?: string }) {
  const watch = useContext(SituationWatch);
  const style = cn(
    "group/m inline-flex min-h-6 items-center gap-1.5 whitespace-nowrap rounded text-[13px] text-[var(--accent-hover)] hover:underline focus-visible:shadow-[0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11",
    className
  );
  const content = (
    <>
      <Play className="h-2.5 w-2.5 shrink-0 fill-current" aria-hidden />
      {label}
    </>
  );
  if (watch) {
    return (
      <button type="button" className={style} onClick={() => watch(keys, cause)}>
        {content}
      </button>
    );
  }
  return href ? (
    <Link href={href} className={style}>
      {content}
    </Link>
  ) : null;
}
