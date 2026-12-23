"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { BadgeIcon, BadgeList, badgeTitle } from "@/components/progress/badge-grid";
import { Panel } from "@/components/studio";
import { useT } from "@/lib/i18n/client";
import type { Badge } from "@/lib/progress/badges";
import { cn } from "@/lib/utils/cn";

/** Earned badges, in the order given: icon and name; what each is for and when it was earned after "Więcej". */
export function ProfileBadges({ badges }: { badges: Badge[] }) {
  const t = useT();
  const [more, setMore] = useState(false);
  return (
    <Panel
      id="profile.badges"
      title={t("profile.badges")}
      summary={<span className="text-[var(--accent-2)]">{badges.length}</span>}
      actions={
        <button
          type="button"
          aria-expanded={more}
          onClick={() => setMore((m) => !m)}
          className="-mr-2 ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-[13px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none"
        >
          {t("profile.more")}
          <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform duration-150", more && "rotate-180")} />
        </button>
      }
    >
      {more ? (
        <BadgeList badges={badges} />
      ) : (
        <ul className="grid grow grid-cols-2 content-start gap-x-2 gap-y-1 p-3 sm:px-5">
          {badges.map((b) => (
            <li key={b.key} className="flex min-h-12 min-w-0 items-center gap-2 sm:gap-3">
              <BadgeIcon badge={b} />
              <span className="min-w-0 text-sm font-semibold leading-tight text-[var(--text-primary)]">{badgeTitle(t, b.key)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
