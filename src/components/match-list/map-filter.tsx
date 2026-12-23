"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Filter } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { matchesHref } from "./format";

/** Map filter kept in the address. On a phone only a filter icon shows, over the same native select. */
export function MapFilter({ maps, value }: { maps: { map: string; matches: number }[]; value?: string }) {
  const router = useRouter();
  const t = useT();
  const [pending, startTransition] = useTransition();
  return (
    <div
      className={cn(
        "relative flex h-9 items-center md:justify-self-end rounded-lg border bg-[var(--surface-2)] text-sm focus-within:border-[var(--accent)] focus-within:shadow-[0_0_0_3px_var(--accent-glow)] max-md:h-11 max-md:min-w-11 max-md:justify-center max-md:gap-2",
        value ? "max-md:px-3 border-[var(--border-active)] text-[var(--accent-hover)]" : "border-[var(--border)] text-[var(--text-secondary)]",
        pending && "opacity-60"
      )}
    >
      <Filter className="h-4 w-4 md:hidden" aria-hidden />
      {value && (
        <span className="font-semibold md:hidden" aria-hidden>
          {mapDisplayName(value)}
        </span>
      )}
      <select
        aria-label={t("matchList.mapFilter")}
        value={value ?? ""}
        onChange={(e) => {
          const map = e.target.value || undefined;
          startTransition(() => router.push(matchesHref({ map }), { scroll: false }));
        }}
        className="h-full cursor-pointer appearance-none bg-transparent pl-3 pr-9 text-[var(--text-primary)] outline-none max-md:absolute max-md:inset-0 max-md:w-full max-md:p-0 max-md:opacity-0"
      >
        <option value="" className="bg-[var(--surface-3)]">
          {t("matchList.allMaps")}
        </option>
        {maps.map((m) => (
          <option key={m.map} value={m.map} className="bg-[var(--surface-3)]">
            {mapDisplayName(m.map)} ({m.matches})
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-[var(--text-tertiary)] max-md:hidden" aria-hidden />
    </div>
  );
}
