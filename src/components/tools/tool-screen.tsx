import type { LucideIcon } from "lucide-react";
import { StartActions } from "@/components/onboarding/getting-started";
import { Studio, StudioHeader } from "@/components/studio";
import { EmptyState, Pager, pageSlice } from "@/components/ui";
import type { ListedMatch } from "@/lib/analysis/duel-zones-load";
import { getT } from "@/lib/i18n/server";
import { MATCHES_PER_PAGE } from "@/lib/library";
import { MatchRows } from "./match-rows";

/** A tool with no match to open yet: its name, one sentence, the next step. */
export function ToolEmptyScreen({ title, icon, empty, text }: { title: string; icon: LucideIcon; empty: string; text: string }) {
  return (
    <Studio>
      <StudioHeader title={title} />
      <div className="p-3 sm:p-5">
        <EmptyState icon={icon} title={empty} description={text} action={<StartActions faceit={false} />} />
      </div>
    </Studio>
  );
}

/** How many rows the screen's one list has, in the screen header. */
export function ScreenCount({ label, n }: { label: string; n: number }) {
  return (
    <span>
      {label} <b className="ml-1 font-mono font-semibold tabular-nums text-[var(--text-primary)]">{n}</b>
    </span>
  );
}

/** Page links under a list; nothing when it fits on one page. `path` is the list's own address, `anchor` the id to land on when the list isn't first on the screen. */
export function ToolPager({ page, pages, path, anchor }: { page: number; pages: number; path: string; anchor?: string }) {
  if (pages <= 1) return null;
  return (
    <div className="border-t border-[var(--border)] py-3">
      <Pager page={page} pages={pages} href={(p) => `${path}${p > 1 ? `?page=${p}` : ""}${anchor ? `#${anchor}` : ""}`} />
    </div>
  );
}

/** The first screen of a tool that works on one match (replay, report, grenades, economy): pick the match. One list, so no collapsible panel around it. */
export async function ToolScreen({
  path,
  title,
  icon,
  matches,
  page,
  closed,
  openLabel,
  empty,
  emptyText,
}: {
  /** The tool's address; a match opens at `<path>/<id>`. */
  path: string;
  title: string;
  icon: LucideIcon;
  matches: ListedMatch[];
  /** Raw `?page=`. */
  page: string | string[] | undefined;
  /** Which matches of the page the tool can't open, and why. */
  closed?: { find: (ids: string[]) => Promise<ReadonlySet<string>>; reason: string };
  openLabel: string;
  empty: string;
  emptyText: string;
}) {
  if (matches.length === 0) return <ToolEmptyScreen title={title} icon={icon} empty={empty} text={emptyText} />;
  const { t } = await getT();
  const shown = pageSlice(matches, Number(page), MATCHES_PER_PAGE);
  return (
    <Studio>
      <StudioHeader
        title={title}
        meta={<ScreenCount label={t("tools.matches")} n={matches.length} />}
      />
      <MatchRows
        matches={shown.items}
        href={(id) => `${path}/${id}`}
        openLabel={openLabel}
        closed={closed && { ids: await closed.find(shown.items.map((m) => m.id)), reason: closed.reason }}
      />
      <ToolPager page={shown.page} pages={shown.pages} path={path} />
    </Studio>
  );
}
