import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import type { MessageKey } from "@/lib/i18n/translate";
import { LinkTabs } from "@/components/ui";
import { Studio } from "@/components/studio";

export type TeamFrameTab = "overview" | "matches" | "rivals" | "tactics" | "squad";

/** Tabs of the one "Drużyna" entry, in the order a week goes: how we play, who is next, what we do about it, who we are. */
const TABS: Array<{ key: TeamFrameTab; label: MessageKey; path: string }> = [
  { key: "overview", label: "teamOverview.title", path: "" },
  { key: "matches", label: "teamOverview.matches", path: "/matches" },
  { key: "rivals", label: "teamRivals.title", path: "/rivals" },
  { key: "tactics", label: "teamTactics.title", path: "/boards" },
  { key: "squad", label: "teamSquad.title", path: "/settings" },
];

/**
 * Frame of every team screen (style A): one surface, one line that says where
 * you are, the team's tabs, then the screen's panels. `title` is the screen's
 * h1; `parent` is the list it belongs to ("Rywale / Team Orka").
 */
export async function TeamFrame({
  team,
  active,
  title,
  parent,
  actions,
  children,
}: {
  team: { id: string; name: string; tag: string | null };
  active: TeamFrameTab;
  title: React.ReactNode;
  parent?: { href: string; label: string };
  /** Right side of the top line: one lime button at most, small controls. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = await getT();
  return (
    <Studio>
      <header className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 px-3 pt-2 sm:px-5">
        <h1 className="flex min-w-0 items-baseline gap-2.5 font-display text-xl font-bold leading-tight tracking-[0.02em] sm:text-[26px]">
          {parent && (
            <>
              <Link
                href={parent.href}
                className="shrink-0 rounded font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none"
              >
                {parent.label}
              </Link>
              <span aria-hidden className="font-normal text-[var(--text-tertiary)]">
                /
              </span>
            </>
          )}
          <span className="min-w-0 truncate">{title}</span>
        </h1>
        {actions && <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <LinkTabs
        label={t("team.tabsLabel")}
        className="px-1.5 sm:px-3.5"
        items={TABS.map((tab) => ({ href: `/team/${team.id}${tab.path}`, label: t(tab.label), active: tab.key === active }))}
      />
      {children}
    </Studio>
  );
}
