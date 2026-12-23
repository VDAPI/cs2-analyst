"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, ChevronRight, Folder, FolderPlus, Loader2, Pencil, Upload } from "lucide-react";
import { Badge, Button, Input, useToast } from "@/components/ui";
import { Panel, usePanel } from "@/components/studio";
import { useLocale, useT } from "@/lib/i18n/client";
import { pluralForm } from "@/lib/i18n/format";
import type { RivalListRow } from "@/lib/team/rival-list";
import { TEAM_NAME_MAX } from "@/lib/team/roster";
import { cn } from "@/lib/utils/cn";
import { formatShortDate } from "@/lib/utils/formatters";
import { mapThumbUrl } from "@/lib/utils/maps";
import { mapDisplayName } from "@/lib/utils/mapNames";
import { pickDemosFor } from "./rival-uploads";

/** Below this the whole list fits on one screen. */
const SEARCH_FROM = 8;
const NEW_GROUP = "+";
const COLUMNS = "@[52rem]/studio:grid @[52rem]/studio:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_72px_112px_148px] @[52rem]/studio:gap-x-5";

interface Group {
  id: string;
  name: string;
}

/** The team's rivals in groups (league, tournament): demos per map (each opens that map's sheet), the plan so far, how we did against them. `prepare` = the next one to get ready for. */
export function RivalList({ teamId, rows, groups, canManage, prepare }: { teamId: string; rows: RivalListRow[]; groups: Group[]; canManage: boolean; prepare: string | null }) {
  const t = useT();
  const toast = useToast();
  const router = useRouter();
  const [query, setQuery] = useState("");
  /** Open "new group" field; a rival id files that rival in it. */
  const [adding, setAdding] = useState<{ rivalId?: string } | null>(null);

  async function call(path: string, method: string, body?: unknown): Promise<boolean> {
    const res = await fetch(`/api/teams/${teamId}/folders${path}`, {
      method,
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    }).catch(() => null);
    if (!res?.ok) toast({ title: t("common.error"), variant: "error" });
    else router.refresh();
    return Boolean(res?.ok);
  }

  const q = query.trim().toLowerCase();
  const shown = q ? rows.filter((r) => [r.name, ...r.players].some((n) => n.toLowerCase().includes(q))) : rows;
  const known = new Set(groups.map((g) => g.id));
  const loose = shown.filter((r) => !r.folderId || !known.has(r.folderId));
  const list = (items: RivalListRow[]) => (
    <ul>
      {items.map((r) => (
        <Row
          key={r.id}
          teamId={teamId}
          rival={r}
          groups={groups}
          canManage={canManage}
          prepare={r.id === prepare}
          onMove={(to) => (to === NEW_GROUP ? setAdding({ rivalId: r.id }) : void call("", "PATCH", { rivalId: r.id, folderId: to || null }))}
        />
      ))}
    </ul>
  );

  return (
    <Panel
      id="rywale.lista"
      title={t("teamRivals.title")}
      summary={rows.length}
      actions={
        <div className="ml-auto flex items-center gap-2 py-1">
          {rows.length >= SEARCH_FROM && (
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("teamRivals.search")}
              aria-label={t("teamRivals.search")}
              className="h-8 w-56 min-w-0 py-0 max-sm:w-36 pointer-coarse:h-11"
            />
          )}
          {canManage && rows.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setAdding(adding ? null : {})} aria-expanded={adding !== null} className="text-[var(--text-secondary)]">
              <FolderPlus className="h-4 w-4" aria-hidden />
              {t("teamRivals.newGroup")}
            </Button>
          )}
        </div>
      }
    >
      {adding && (
        <NameForm
          label={t("teamRivals.groupName")}
          placeholder={t("teamRivals.groupPlaceholder")}
          onCancel={() => setAdding(null)}
          onSave={async (name) => {
            if (await call("", "POST", { name, rivalId: adding.rivalId })) setAdding(null);
          }}
        />
      )}
      {rows.length > 0 && (
        <div aria-hidden className="hidden border-b border-[var(--border)] px-3 text-xs text-[var(--text-tertiary)] sm:px-5 @[52rem]/studio:flex">
          <div className={cn("min-w-0 flex-1 py-2", COLUMNS)}>
            <span>{t("teamRivals.colRival")}</span>
            <span>{t("teamRivals.colMaps")}</span>
            <span>{t("teamRivals.colPlan")}</span>
            <span>{t("teamRivals.colLast")}</span>
            <span>{t("teamRivals.colMet")}</span>
          </div>
          <span className={cn("shrink-0", canManage && groups.length > 0 ? "w-14" : "w-5")} />
        </div>
      )}
      {rows.length === 0 && groups.length === 0 && <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamRivals.empty")}</p>}
      {q !== "" && shown.length === 0 && <p className="px-3 py-4 text-sm text-[var(--text-secondary)] sm:px-5">{t("teamRivals.notFound")}</p>}
      {groups.map((g) => {
        const items = shown.filter((r) => r.folderId === g.id);
        if (q && items.length === 0) return null;
        return (
          <GroupSection
            key={g.id}
            group={g}
            count={items.length}
            canManage={canManage}
            onRename={(name) => call(`/${g.id}`, "PATCH", { name })}
            onDelete={() => call(`/${g.id}`, "DELETE")}
          >
            {items.length > 0 ? list(items) : <p className="px-3 py-3 text-sm text-[var(--text-tertiary)] sm:px-5">{t("teamRivals.emptyGroup")}</p>}
          </GroupSection>
        );
      })}
      {loose.length > 0 && groups.length > 0 && <GroupSection group={{ id: "none", name: t("teamRivals.noGroup") }} count={loose.length}>{list(loose)}</GroupSection>}
      {loose.length > 0 && groups.length === 0 && list(loose)}
    </Panel>
  );
}

function GroupSection({
  group,
  count,
  canManage = false,
  onRename,
  onDelete,
  children,
}: {
  group: Group;
  count: number;
  canManage?: boolean;
  onRename?: (name: string) => Promise<boolean>;
  onDelete?: () => void;
  children: React.ReactNode;
}) {
  const t = useT();
  const { open, toggle } = usePanel(`rywale.g-${group.id}`);
  const [editing, setEditing] = useState(false);
  return (
    <section aria-label={group.name}>
      {editing && onRename ? (
        <NameForm
          label={t("teamRivals.groupName")}
          initial={group.name}
          onCancel={() => setEditing(false)}
          onSave={async (name) => {
            if (await onRename(name)) setEditing(false);
          }}
          extra={
            <Button type="button" variant="danger" size="sm" className="h-9" onClick={onDelete}>
              {t("teamRivals.deleteGroup")}
            </Button>
          }
        />
      ) : (
        <div className="flex items-center gap-1 border-b border-[var(--border)] bg-[var(--surface-2)] px-3 sm:px-5">
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded text-left text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:shadow-[inset_0_0_0_2px_var(--accent)] focus-visible:outline-none pointer-coarse:min-h-11"
          >
            <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", !open && "-rotate-90")} aria-hidden />
            <span className="truncate">{group.name}</span>
            <span className="font-mono font-normal tabular-nums text-[var(--text-tertiary)]">{count}</span>
          </button>
          {canManage && (
            <button type="button" onClick={() => setEditing(true)} aria-label={t("teamRivals.editGroup", { name: group.name })} className={rowIcon}>
              <Pencil className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </div>
      )}
      {open && children}
    </section>
  );
}

const mapChip =
  "relative z-10 inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border)] pl-1.5 pr-2.5 text-[13px] font-semibold transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-muted)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11";

const rowIcon =
  "relative grid h-9 w-9 shrink-0 place-items-center rounded-md text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-primary)] focus-visible:shadow-[0_0_0_3px_var(--accent-glow)] focus-visible:outline-none pointer-coarse:h-11 pointer-coarse:w-11";

function NameForm({
  label,
  placeholder,
  initial = "",
  onSave,
  onCancel,
  extra,
}: {
  label: string;
  placeholder?: string;
  initial?: string;
  onSave: (name: string) => Promise<void>;
  onCancel: () => void;
  extra?: React.ReactNode;
}) {
  const t = useT();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 sm:px-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true);
        await onSave(name.trim());
        setBusy(false);
      }}
      onKeyDown={(e) => e.key === "Escape" && onCancel()}
    >
      <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={TEAM_NAME_MAX} aria-label={label} placeholder={placeholder} className="h-9 max-w-72 py-0 pointer-coarse:h-11" />
      <Button type="submit" size="sm" className="h-9" disabled={busy || !name.trim()}>
        {t("teamRivals.save")}
      </Button>
      {extra}
    </form>
  );
}

function Row({
  teamId,
  rival: r,
  groups,
  canManage,
  prepare,
  onMove,
}: {
  teamId: string;
  rival: RivalListRow;
  groups: Group[];
  canManage: boolean;
  prepare: boolean;
  onMove: (groupId: string) => void;
}) {
  const t = useT();
  const group = groups.find((g) => g.id === r.folderId);
  const locale = useLocale();
  const met = r.lastMeeting;
  const { won, lost, drawn } = r.record;
  const sheet = `/team/${teamId}/rivals/${r.id}`;
  return (
    <li className="relative flex items-center border-b border-[var(--border)] px-3 last:border-b-0 transition-colors hover:bg-[var(--surface-2)] sm:px-5">
      <div className={cn("flex min-w-0 flex-1 flex-col gap-y-2 py-3 @[52rem]/studio:items-center @[52rem]/studio:py-2.5", COLUMNS)}>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            {/* The link covers the row; the maps, "add demos" and the group picker sit above it. */}
            <Link
              href={sheet}
              className="truncate font-display text-base font-semibold after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--accent)]"
            >
              {r.name}
            </Link>
            {prepare && <Badge className="shrink-0">{t("teamRivals.prepare")}</Badge>}
          </div>
          <p className="truncate text-[13px] text-[var(--text-secondary)]">{r.players.length > 0 ? r.players.join(", ") : t("teamRivals.noPlayers")}</p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {r.maps.map((m) => (
            <Link key={m.map} href={`${sheet}?map=${m.map}`} aria-label={`${r.name}, ${mapDisplayName(m.map)}: ${t(`teamRival.demos.${pluralForm(locale, m.demos)}`, { n: m.demos })}`} className={mapChip}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mapThumbUrl(m.map)} alt="" className="h-6 w-6 object-contain brightness-200" />
              {mapDisplayName(m.map)}
              <span className="font-mono font-normal tabular-nums text-[var(--text-secondary)]">{m.demos}</span>
              {!!m.plan && <Check className="h-3.5 w-3.5 text-[var(--good)]" aria-label={t("teamRivals.planned")} />}
            </Link>
          ))}
          {r.busy > 0 && (
            <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)] motion-reduce:animate-none" aria-hidden />
              {t("teamRivals.busy", { n: r.busy })}
            </span>
          )}
          {r.maps.length === 0 &&
            r.busy === 0 &&
            (canManage ? (
              <Button variant="secondary" size="sm" className="relative z-10 pointer-coarse:h-11" onClick={() => pickDemosFor(r.id)}>
                <Upload className="h-3.5 w-3.5" aria-hidden />
                {t("teamRivals.addDemos")}
              </Button>
            ) : (
              <span className="text-[13px] text-[var(--text-tertiary)]">{t("teamRivals.noDemos")}</span>
            ))}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 @[52rem]/studio:contents">
          <Fact label={t("teamRivals.colPlan")}>{r.plan > 0 && <span className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">{r.plan}</span>}</Fact>
          <Fact label={t("teamRivals.colLast")}>{r.lastDemo && <span className="font-mono tabular-nums">{formatShortDate(r.lastDemo)}</span>}</Fact>
          <Fact label={t("teamRivals.colMet")}>
            {met && (
              <>
                <b className={cn("font-mono text-base font-semibold tabular-nums", won > lost ? "text-[var(--accent-2)]" : "text-[var(--text-primary)]")}>
                  {won}–{lost}
                  {drawn > 0 && `–${drawn}`}
                </b>
                <span className="ml-2 text-xs text-[var(--text-tertiary)] @[52rem]/studio:ml-0 @[52rem]/studio:block">
                  {t("teamRivals.lastly")}{" "}
                  <span className="font-mono tabular-nums">
                    {met.us}:{met.them}, {formatShortDate(met.date)}
                  </span>
                </span>
              </>
            )}
          </Fact>
        </div>
      </div>
      {canManage && groups.length > 0 && (
        <span className={cn(rowIcon, "z-10 focus-within:shadow-[0_0_0_3px_var(--accent-glow)]")}>
          <Folder className="h-4 w-4" aria-hidden />
          <select
            value={group?.id ?? ""}
            onChange={(e) => onMove(e.target.value)}
            aria-label={t("teamRivals.moveRival", { name: r.name })}
            title={group?.name ?? t("teamRivals.noGroup")}
            className="absolute inset-0 cursor-pointer appearance-none bg-[var(--surface-2)] text-sm text-[var(--text-primary)] opacity-0"
          >
            <option value="">{t("teamRivals.noGroup")}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
            <option value={NEW_GROUP}>{t("teamRivals.newGroup")}…</option>
          </select>
        </span>
      )}
      <ChevronRight className="ml-1 h-4 w-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden />
    </li>
  );
}

/** A table cell on wide screens, "label value" on a phone; nothing to show = a dash, or nothing at all. */
function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className={cn("whitespace-nowrap text-sm text-[var(--text-secondary)]", !children && "hidden @[52rem]/studio:block")}>
      <span className="mr-1.5 text-xs text-[var(--text-tertiary)] @[52rem]/studio:hidden">{label}</span>
      {children || <span className="text-[var(--text-tertiary)]">–</span>}
    </span>
  );
}
