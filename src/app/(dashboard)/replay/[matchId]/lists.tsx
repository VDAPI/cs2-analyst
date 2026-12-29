"use client";

import type { ReactNode } from "react";
import { ChevronDown, Pencil } from "lucide-react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { useNotesCount } from "@/components/replay/notes/notes-provider";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils/cn";
import { KillList, useVisibleKills } from "./kill-list";
import { MistakeList, ReportLink, useMistakeRows } from "./mistake-list";
import { NotesList } from "./on-demand";
import { useReplayScreen } from "./replay-context";
import { RosterPair } from "./roster";
import { focusRing, iconButton } from "./styles";
import { usePhoneLists } from "./use-panels";

function Tab({ value, count, dot, waits, children }: { value: string; count?: number; dot?: boolean; /** Something there isn't saved yet. */ waits?: string; children: ReactNode }) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      className={cn(
        "relative flex h-10 shrink-0 max-lg:h-11 items-center gap-1 whitespace-nowrap rounded-t-lg border-b-2 border-transparent px-1.5 text-sm text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] data-[state=active]:border-[var(--accent)] data-[state=active]:text-[var(--text-primary)] lg:px-2",
        focusRing
      )}
    >
      {children}
      {!!count && <span className="font-mono text-xs text-[var(--text-tertiary)]">{count}</span>}
      {dot && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[var(--accent-2)]" />}
      {waits && <Pencil role="img" aria-label={waits} className="h-3 w-3 text-[var(--accent-2)]" />}
    </TabsPrimitive.Trigger>
  );
}

function NotesTab() {
  const t = useT();
  const { total, unseen, waiting } = useNotesCount();
  return (
    <Tab value="notes" count={total} dot={unseen > 0} waits={waiting > 0 ? t("replay2d.draw.sketch") : undefined}>
      {t("replay2d.player.notes")}
    </Tab>
  );
}

function MistakesTab() {
  const t = useT();
  const rows = useMistakeRows(true);
  return (
    <Tab value="mistakes" count={rows.length}>
      {t("replay2d.player.mistakes")}
    </Tab>
  );
}

const content = "flex min-h-0 flex-1 flex-col focus-visible:outline-none data-[state=inactive]:hidden";

/** Right panel: mistakes and notes under the T roster. */
export function SideLists() {
  const t = useT();
  return (
    <TabsPrimitive.Root defaultValue="mistakes" className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-between">
        <TabsPrimitive.List aria-label={t("replay2d.player.lists")} className="flex">
          <MistakesTab />
          <NotesTab />
        </TabsPrimitive.List>
        <ReportLink />
      </div>
      <TabsPrimitive.Content value="mistakes" className={content}>
        <MistakeList />
      </TabsPrimitive.Content>
      <TabsPrimitive.Content value="notes" className={cn(content, "overflow-y-auto")}>
        <NotesList />
      </TabsPrimitive.Content>
    </TabsPrimitive.Root>
  );
}

/** Phone: everything in tabs under the map; folds to the tab row for a bigger map. */
export function PhoneLists() {
  const t = useT();
  const { open, toggle } = usePhoneLists();
  const { phoneTab: tab, setPhoneTab: setTab } = useReplayScreen();
  const kills = useVisibleKills();
  return (
    <TabsPrimitive.Root
      value={open ? tab : ""}
      onValueChange={(v) => {
        setTab(v);
        if (!open) toggle?.();
      }}
      className={cn("flex min-h-0 flex-col px-2", open && "flex-1")}
    >
      <div className="flex shrink-0 items-center justify-between">
        <TabsPrimitive.List aria-label={t("replay2d.player.lists")} className="flex min-w-0">
          <Tab value="players">{t("replay2d.player.players")}</Tab>
          <MistakesTab />
          <NotesTab />
          <Tab value="kills" count={kills.length}>
            {t("replay2d.player.kills")}
          </Tab>
        </TabsPrimitive.List>
        {toggle && (
          <button type="button" onClick={toggle} aria-expanded={open} aria-label={t(open ? "replay2d.player.fold" : "replay2d.player.unfold")} className={iconButton}>
            <ChevronDown className={cn("h-5 w-5 transition-transform", !open && "rotate-180")} aria-hidden />
          </button>
        )}
      </div>
      <TabsPrimitive.Content value="players" className={content}>
        <RosterPair />
      </TabsPrimitive.Content>
      <TabsPrimitive.Content value="mistakes" className={content}>
        <MistakeList withReport />
      </TabsPrimitive.Content>
      <TabsPrimitive.Content value="notes" className={cn(content, "overflow-y-auto")}>
        <NotesList />
      </TabsPrimitive.Content>
      <TabsPrimitive.Content value="kills" className={cn(content, "pt-1.5")}>
        <KillList />
      </TabsPrimitive.Content>
    </TabsPrimitive.Root>
  );
}
