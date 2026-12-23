"use client";

import { useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { useToast } from "@/components/ui";
import { Panel } from "@/components/studio";
import { RareSection } from "@/components/team/rival/rare-section";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/translate";
import { MAX_EXTRA_PLAYERS } from "@/lib/team/roster";
import type { Suggestion } from "@/lib/team/squad";
import { cn } from "@/lib/utils/cn";
import { SteamIdForm } from "./identity-picker";

/** Players without an account: one tap for somebody who often played with us, SteamID for the rest. */
export function AddPlayer({
  peers,
  extras,
  roster,
  busy,
  open,
  onSave,
}: {
  peers: Suggestion[];
  /** SteamIDs on the list by hand now. */
  extras: string[];
  /** Every SteamID on the roster. */
  roster: string[];
  busy: boolean;
  /** Somebody is still missing from the five; later the section waits shut. */
  open: boolean;
  onSave: (extras: string[]) => Promise<boolean>;
}) {
  const t = useT();
  const locale = useLocale();
  const toast = useToast();
  const [other, setOther] = useState(false);

  async function add(steamId: string, name = steamId) {
    if (roster.includes(steamId)) toast({ title: t("teamSquad.addExists"), variant: "warning" });
    else if (extras.length >= MAX_EXTRA_PLAYERS) toast({ title: t("teamSquad.addFull", { n: extras.length }), variant: "warning" });
    else if (await onSave([...extras, steamId])) {
      toast({ title: t("teamSquad.added", { name }), variant: "success" });
      return true;
    }
    return false;
  }

  const form = { submit: t("teamSquad.addSubmit"), busy, onSubmit: (id: string) => add(id) };

  const names = peers
    .map((p) => p.name)
    .slice(0, 3)
    .join(", ");
  const body = (
    <div className="flex flex-col gap-3 px-3 py-4 sm:px-5">
      {peers.length > 0 && (
        <>
          <h3 className="text-[13px] text-[var(--text-secondary)]">{t("teamSquad.addPeers")}</h3>
          <ul className="flex flex-wrap gap-2">
            {peers.map((p) => (
              <li key={p.steamId} className="min-w-0 max-sm:w-full">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void add(p.steamId, p.name)}
                  aria-label={t("teamSquad.addOne", { name: p.name })}
                  className="group/add flex h-11 w-full items-center gap-3 rounded-md border border-[var(--border)] pl-3 pr-2 text-sm transition-colors hover:border-[var(--accent)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none disabled:opacity-40"
                >
                  <span className="truncate font-display text-base font-semibold">{p.name}</span>
                  <span className="shrink-0 font-mono text-[13px] tabular-nums text-[var(--text-secondary)]">
                    {t(`teamSquad.matches.${pluralForm(locale, p.matches ?? 0)}`, { n: p.matches ?? 0 })}
                  </span>
                  <Plus
                    aria-hidden
                    className="ml-auto h-7 w-7 shrink-0 rounded bg-[var(--accent-muted)] p-1.5 text-[var(--accent-hover)] group-hover/add:bg-[var(--accent)] group-hover/add:text-[var(--on-accent)]"
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {peers.length === 0 ? (
        <SteamIdForm {...form} />
      ) : (
        <div>
          <button
            type="button"
            aria-expanded={other}
            onClick={() => setOther(!other)}
            className="-ml-1 inline-flex min-h-9 items-center gap-1.5 rounded px-1 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:min-h-11"
          >
            {t("teamSquad.addOther")}
            <ChevronDown aria-hidden className={cn("h-4 w-4 transition-transform", other && "rotate-180")} />
          </button>
          {other && <SteamIdForm {...form} className="mt-1" />}
        </div>
      )}
    </div>
  );
  return open ? (
    <Panel id="sklad.dodaj" title={t("teamSquad.add")} summary={names || undefined}>
      {body}
    </Panel>
  ) : (
    <RareSection title={t("teamSquad.add")} summary={names}>
      {body}
    </RareSection>
  );
}
