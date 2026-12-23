"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button, Input, useToast } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import type { RivalCandidates } from "@/lib/team/rival-list";
import { MAX_RIVAL_PLAYERS, TEAM_NAME_MAX, parseSteamIdList } from "@/lib/team/roster";
import { formatShortDate } from "@/lib/utils/formatters";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { cn } from "@/lib/utils/cn";

type Source = "team" | "library" | "manual";

/**
 * Adding a rival without uploading: from our match, from a demo in the
 * library, by SteamID. With `rivalId` the lineup goes to that rival, which has
 * no players yet; without it a new rival is made.
 */
export function RivalAdd({ teamId, rivalId, fromTeam, fromLibrary }: { teamId: string; rivalId?: string } & RivalCandidates) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [source, setSource] = useState<Source>(fromTeam.length > 0 ? "team" : fromLibrary.length > 0 ? "library" : "manual");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [ids, setIds] = useState("");

  async function create(body: Record<string, unknown>) {
    setBusy(true);
    const res = await fetch(`/api/teams/${teamId}/rivals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(name.trim() ? { ...body, name: name.trim() } : body),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast({ title: res?.status === 409 ? t("rivals.limit") : t("common.error"), variant: "error" });
    const { id, existed } = (await res.json()) as { id: string; existed?: boolean };
    if (existed) toast({ title: t("teamRivals.existed") });
    router.push(`/team/${teamId}/rivals/${id}`);
    router.refresh();
  }

  async function fill(steamIds: string[]) {
    setBusy(true);
    const res = await fetch(`/api/teams/${teamId}/rivals/${rivalId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ steamIds }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast({ title: t("common.error"), variant: "error" });
    router.refresh();
  }

  function createManual() {
    const { ids: list, invalid } = parseSteamIdList(ids);
    if (invalid.length || list.length === 0) {
      return toast({ title: t("team.steamIdInvalidList", { ids: invalid.slice(0, 3).join(", ") || "—" }), variant: "error" });
    }
    const steamIds = list.slice(0, MAX_RIVAL_PLAYERS);
    if (rivalId) return void fill(steamIds);
    if (!name.trim()) return toast({ title: t("rivals.nameRequired"), variant: "error" });
    void create({ steamIds });
  }

  const tabs: Array<{ key: Source; label: string }> = [
    { key: "team", label: t("rivals.fromTeam") },
    { key: "library", label: t("rivals.fromLibrary") },
    { key: "manual", label: t("rivals.fromManual") },
  ];
  const candidates = source === "team" ? fromTeam : fromLibrary;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="tablist" aria-label={t("teamRivals.otherWays")} className="flex gap-1 max-sm:w-full">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={source === tab.key}
              onClick={() => setSource(tab.key)}
              className={cn(
                "min-h-9 rounded-md px-3 text-sm font-medium transition-colors focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none max-sm:flex-1 max-sm:px-1.5 pointer-coarse:min-h-11",
                source === tab.key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {!rivalId && (
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={TEAM_NAME_MAX}
            aria-label={source === "manual" ? t("rivals.name") : t("rivals.nameOptional")}
            placeholder={source === "manual" ? t("rivals.name") : t("rivals.nameOptional")}
            className="h-9 py-0 sm:max-w-64 pointer-coarse:h-11"
          />
        )}
      </div>

      {source === "manual" ? (
        <div className="flex flex-wrap items-end gap-3">
          <textarea
            value={ids}
            onChange={(e) => setIds(e.target.value)}
            rows={5}
            aria-label={t("rivals.steamIds", { n: MAX_RIVAL_PLAYERS })}
            placeholder={`${t("rivals.steamIds", { n: MAX_RIVAL_PLAYERS })}\n76561198000000011\n76561198000000012`}
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-4)] px-3 py-2 font-mono text-sm placeholder:text-[var(--text-disabled)] focus:border-[var(--accent)] focus:outline-none sm:max-w-md"
          />
          <Button disabled={busy} onClick={createManual}>
            <Plus className="h-4 w-4" aria-hidden />
            {t(rivalId ? "teamRivals.addPlayers" : "rivals.add")}
          </Button>
        </div>
      ) : candidates.length === 0 ? (
        <p className="text-sm text-[var(--text-secondary)]">{t(source === "team" ? "rivals.noTeamMatches" : "rivals.noLibrary")}</p>
      ) : (
        <ul className="max-h-80 overflow-y-auto border-t border-[var(--border)]">
          {candidates.map((c) => (
            <li key={`${c.matchId}${c.side}`} className="flex min-h-12 min-w-0 items-center gap-3 border-b border-[var(--border)] py-1.5 last:border-b-0">
              <span className="w-24 shrink-0 text-sm font-medium sm:w-44">
                {mapDisplayName(c.map)} <span className="font-mono text-xs text-[var(--text-tertiary)] max-sm:block">{formatShortDate(c.date)}</span>
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-secondary)]">{c.players.slice(0, 5).map((p) => p.name).join(", ")}</span>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                aria-label={t(rivalId ? "teamRivals.thisTeam" : "rivals.scout")}
                onClick={() => void (rivalId ? fill(c.players.map((p) => p.steamId).slice(0, MAX_RIVAL_PLAYERS)) : create({ fromMatchId: c.matchId, side: c.side }))}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                <span className="max-sm:sr-only">{t(rivalId ? "teamRivals.thisTeam" : "rivals.scoutShort")}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
